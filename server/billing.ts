import Stripe from "stripe";
import { eq } from "drizzle-orm";

import {
  INK_TIERS,
  getInkRefillPack,
  normalizeInkTier,
  type InkTierId,
} from "../src/lib/ink.js";
import { auth } from "./auth.js";
import { db } from "./db/drizzle.js";
import { stripeWebhookEvents, user } from "./db/schema.js";
import { readJson, json } from "./http.js";
import { creditInkDrops, getInkStateForUser } from "./ink.js";

const PAID_TIERS = new Set<InkTierId>(["starter", "pro", "ultra"]);
const PAID_PERIODS = new Set(["monthly", "weekly"]);

type PaidPeriod = "monthly" | "weekly";

function stripeClient(): Stripe | null {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return null;
  return new Stripe(key);
}

function appBaseUrl(): string {
  return (
    process.env.BETTER_AUTH_URL ??
    process.env.PUBLIC_APP_URL ??
    "http://localhost:1420"
  ).replace(/\/+$/, "");
}

function lookupKeyFor(tier: InkTierId, period: PaidPeriod): string {
  return `charia_${tier}_${period}`;
}

function parseLookupKey(
  lookupKey: string | null | undefined,
): { tier: InkTierId; period: PaidPeriod } | null {
  if (!lookupKey) return null;
  const match = /^charia_(starter|pro|ultra)_(monthly|weekly)$/.exec(lookupKey);
  if (!match) return null;
  const tier = normalizeInkTier(match[1]);
  const period = match[2] as PaidPeriod;
  if (!PAID_TIERS.has(tier) || !PAID_PERIODS.has(period)) return null;
  return { tier, period };
}

interface BillingUserRow {
  id: string;
  email: string;
  name: string;
  plan: string | null;
  billingPeriod: string | null;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  pendingPlan: string | null;
  pendingBillingPeriod: string | null;
  pendingPlanEffectiveAt: Date | null;
  planOverride: boolean;
}

async function billingUserFor(userId: string): Promise<BillingUserRow | null> {
  const [row] = await db
    .select({
      id: user.id,
      email: user.email,
      name: user.name,
      plan: user.plan,
      billingPeriod: user.billingPeriod,
      stripeCustomerId: user.stripeCustomerId,
      stripeSubscriptionId: user.stripeSubscriptionId,
      pendingPlan: user.pendingPlan,
      pendingBillingPeriod: user.pendingBillingPeriod,
      pendingPlanEffectiveAt: user.pendingPlanEffectiveAt,
      planOverride: user.planOverride,
    })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  return row ?? null;
}

async function setUserBilling(
  userId: string,
  update: {
    plan: InkTierId;
    billingPeriod: "monthly" | "weekly";
    stripeCustomerId?: string | null;
    stripeSubscriptionId?: string | null;
    stripeCancelAtPeriodEnd?: boolean;
    stripeCurrentPeriodEnd?: Date | null;
    pendingPlan?: InkTierId | null;
    pendingBillingPeriod?: PaidPeriod | null;
    pendingPlanEffectiveAt?: Date | null;
    planOverride?: boolean;
  },
): Promise<void> {
  const patch: Record<string, unknown> = {
    plan: update.plan,
    billingPeriod: update.billingPeriod,
  };
  if (update.stripeCustomerId !== undefined) {
    patch.stripeCustomerId = update.stripeCustomerId;
  }
  if (update.stripeSubscriptionId !== undefined) {
    patch.stripeSubscriptionId = update.stripeSubscriptionId;
  }
  if (update.stripeCancelAtPeriodEnd !== undefined) {
    patch.stripeCancelAtPeriodEnd = update.stripeCancelAtPeriodEnd;
  }
  if (update.stripeCurrentPeriodEnd !== undefined) {
    patch.stripeCurrentPeriodEnd = update.stripeCurrentPeriodEnd;
  }
  if (update.pendingPlan !== undefined) {
    patch.pendingPlan = update.pendingPlan;
  }
  if (update.pendingBillingPeriod !== undefined) {
    patch.pendingBillingPeriod = update.pendingBillingPeriod;
  }
  if (update.pendingPlanEffectiveAt !== undefined) {
    patch.pendingPlanEffectiveAt = update.pendingPlanEffectiveAt;
  }
  if (update.planOverride !== undefined) {
    patch.planOverride = update.planOverride;
  }
  await db.update(user).set(patch).where(eq(user.id, userId));
  // Materialize the Ink Well transition immediately so upgrades fill the well
  // and downgrades clamp to the new ceiling without waiting for the next read.
  await getInkStateForUser(userId);
}

function subscriptionEndsAt(subscription: Stripe.Subscription): Date | null {
  const unix =
    subscription.cancel_at ??
    subscription.items.data[0]?.current_period_end ??
    null;
  return unix ? new Date(unix * 1000) : null;
}

function resumeUpdateParams(
  subscription: Stripe.Subscription,
): Stripe.SubscriptionUpdateParams {
  if (subscription.cancel_at_period_end) {
    return { cancel_at_period_end: false };
  }
  if (subscription.cancel_at) {
    return { cancel_at: "" };
  }
  return {};
}

function subscriptionIsCanceling(subscription: Stripe.Subscription): boolean {
  // Stripe may schedule the end via `cancel_at` (rather than setting
  // `cancel_at_period_end`) depending on the API version; treat both as
  // "cancels at period end".
  return Boolean(subscription.cancel_at_period_end || subscription.cancel_at);
}

const TIER_RANK: Record<InkTierId, number> = {
  free: 0,
  starter: 1,
  pro: 2,
  ultra: 3,
};

/** Monthly counts as higher commitment than weekly for the same tier. */
function planRank(tier: InkTierId, period: PaidPeriod): number {
  return TIER_RANK[tier] * 2 + (period === "monthly" ? 1 : 0);
}

function normalizePeriod(value: string | null | undefined): PaidPeriod {
  return value === "weekly" ? "weekly" : "monthly";
}

async function releaseSubscriptionSchedule(
  stripe: Stripe,
  subscription: Stripe.Subscription,
): Promise<void> {
  if (!subscription.schedule) return;
  const scheduleId =
    typeof subscription.schedule === "string"
      ? subscription.schedule
      : subscription.schedule.id;
  try {
    await stripe.subscriptionSchedules.release(scheduleId);
  } catch (error) {
    if (!(error instanceof Stripe.errors.StripeInvalidRequestError)) {
      throw error;
    }
  }
}

/**
 * Schedule a price change for the end of the current billing period. The
 * customer keeps their current plan until then; Stripe switches the price on
 * the next renewal with no proration.
 */
async function scheduleDowngrade(
  stripe: Stripe,
  subscription: Stripe.Subscription,
  priceId: string,
  metadata: Record<string, string>,
): Promise<Date> {
  const now = Math.floor(Date.now() / 1000);
  let schedule: Stripe.SubscriptionSchedule;
  if (subscription.schedule) {
    const scheduleId =
      typeof subscription.schedule === "string"
        ? subscription.schedule
        : subscription.schedule.id;
    schedule = await stripe.subscriptionSchedules.retrieve(scheduleId);
  } else {
    schedule = await stripe.subscriptionSchedules.create({
      from_subscription: subscription.id,
    });
  }

  const currentPhase =
    schedule.phases.find(
      (phase) =>
        phase.start_date <= now &&
        (phase.end_date === null || phase.end_date === undefined
          ? true
          : phase.end_date > now),
    ) ?? schedule.phases[schedule.phases.length - 1];
  const endDate =
    currentPhase?.end_date ??
    subscription.items.data[0]?.current_period_end ??
    null;
  if (!currentPhase || !endDate) {
    throw new Error("Could not determine the current billing period end.");
  }

  const currentItems = currentPhase.items.map((item) => ({
    price: typeof item.price === "string" ? item.price : item.price.id,
    quantity: item.quantity ?? 1,
  }));

  await stripe.subscriptionSchedules.update(schedule.id, {
    end_behavior: "release",
    phases: [
      {
        items: currentItems,
        start_date: currentPhase.start_date,
        end_date: endDate,
        proration_behavior: "none",
        metadata: { ...subscription.metadata },
      },
      {
        items: [{ price: priceId, quantity: 1 }],
        start_date: endDate,
        proration_behavior: "none",
        metadata: { ...metadata },
      },
    ],
  });

  return new Date(endDate * 1000);
}

async function parseSubscriptionPlan(
  stripe: Stripe,
  subscription: Stripe.Subscription,
): Promise<{ tier: InkTierId; period: PaidPeriod } | null> {
  const price = subscription.items.data[0]?.price;
  let lookupKey = price?.lookup_key ?? null;
  if (!lookupKey && price?.id) {
    const resolved = await stripe.prices.retrieve(price.id);
    lookupKey = resolved.lookup_key ?? null;
  }
  return parseLookupKey(lookupKey);
}

interface ScheduledPlan {
  tier: InkTierId;
  period: PaidPeriod;
  effectiveAt: Date;
}

async function pendingFromSchedule(
  stripe: Stripe,
  subscription: Stripe.Subscription,
  current: { tier: InkTierId; period: PaidPeriod } | null,
): Promise<ScheduledPlan | null> {
  if (!subscription.schedule) return null;
  const scheduleId =
    typeof subscription.schedule === "string"
      ? subscription.schedule
      : subscription.schedule.id;
  let schedule: Stripe.SubscriptionSchedule;
  try {
    schedule = await stripe.subscriptionSchedules.retrieve(scheduleId);
  } catch (error) {
    if (error instanceof Stripe.errors.StripeInvalidRequestError) return null;
    throw error;
  }
  if (schedule.status !== "active" && schedule.status !== "not_started") {
    return null;
  }
  const now = Math.floor(Date.now() / 1000);
  const future = schedule.phases.find((phase) => phase.start_date > now);
  const item = future?.items[0];
  if (!future || !item) return null;
  const itemPrice = item.price;
  let lookupKey =
    typeof itemPrice === "string" ? null : (itemPrice.lookup_key ?? null);
  if (!lookupKey) {
    const priceId =
      typeof itemPrice === "string" ? itemPrice : itemPrice.id;
    const resolved = await stripe.prices.retrieve(priceId);
    lookupKey = resolved.lookup_key ?? null;
  }
  const parsed = parseLookupKey(lookupKey);
  if (!parsed) return null;
  if (
    current &&
    current.tier === parsed.tier &&
    current.period === parsed.period
  ) {
    return null;
  }
  return {
    tier: parsed.tier,
    period: parsed.period,
    effectiveAt: new Date(future.start_date * 1000),
  };
}

async function applySubscription(
  stripe: Stripe,
  subscription: Stripe.Subscription,
  options: { clearPending?: boolean; clearOverride?: boolean } = {},
): Promise<void> {
  const metadataUserId =
    typeof subscription.metadata?.userId === "string"
      ? subscription.metadata.userId
      : null;
  const customerId =
    typeof subscription.customer === "string"
      ? subscription.customer
      : subscription.customer.id;

  let userId = metadataUserId;
  if (!userId) {
    const [row] = await db
      .select({ id: user.id })
      .from(user)
      .where(eq(user.stripeCustomerId, customerId))
      .limit(1);
    userId = row?.id ?? null;
  }
  if (!userId) {
    console.error("[billing] subscription has no matching user", subscription.id);
    return;
  }

  const row = await billingUserFor(userId);
  const pinned = Boolean(row?.planOverride) && !options.clearOverride;
  const status = subscription.status;
  const paidStatuses = new Set(["active", "trialing", "past_due"]);

  if (status === "canceled" || status === "unpaid" || status === "incomplete_expired") {
    if (pinned && row) {
      // Keep the admin-pinned plan; only detach the ended Stripe subscription.
      await setUserBilling(userId, {
        plan: normalizeInkTier(row.plan),
        billingPeriod: normalizePeriod(row.billingPeriod),
        stripeCustomerId: customerId,
        stripeSubscriptionId: null,
        stripeCancelAtPeriodEnd: false,
        stripeCurrentPeriodEnd: null,
      });
      return;
    }
    await setUserBilling(userId, {
      plan: "free",
      billingPeriod: "monthly",
      stripeCustomerId: customerId,
      stripeSubscriptionId: null,
      stripeCancelAtPeriodEnd: false,
      stripeCurrentPeriodEnd: null,
      pendingPlan: null,
      pendingBillingPeriod: null,
      pendingPlanEffectiveAt: null,
      ...(options.clearOverride ? { planOverride: false } : {}),
    });
    return;
  }

  if (!paidStatuses.has(status)) {
    // incomplete / paused etc.: leave the user's current plan in place.
    return;
  }

  const parsed = await parseSubscriptionPlan(stripe, subscription);
  if (!parsed) {
    console.error(
      "[billing] subscription price has no Charia lookup key",
      subscription.id,
      subscription.items.data[0]?.price?.id,
    );
    return;
  }

  if (pinned && row) {
    // Admin set this account's plan manually; keep it and only record the
    // Stripe subscription bookkeeping so billing summaries stay accurate.
    await setUserBilling(userId, {
      plan: normalizeInkTier(row.plan),
      billingPeriod: normalizePeriod(row.billingPeriod),
      stripeCustomerId: customerId,
      stripeSubscriptionId: subscription.id,
      stripeCancelAtPeriodEnd: subscriptionIsCanceling(subscription),
      stripeCurrentPeriodEnd: subscriptionEndsAt(subscription),
    });
    return;
  }

  const pendingTier = row?.pendingPlan
    ? normalizeInkTier(row.pendingPlan)
    : null;
  const pendingPeriod = row?.pendingBillingPeriod
    ? normalizePeriod(row.pendingBillingPeriod)
    : null;
  const pendingApplied =
    pendingTier === parsed.tier && pendingPeriod === parsed.period;
  const clearPending = options.clearPending || pendingApplied;

  await setUserBilling(userId, {
    plan: parsed.tier,
    billingPeriod: parsed.period,
    stripeCustomerId: customerId,
    stripeSubscriptionId: subscription.id,
    stripeCancelAtPeriodEnd: subscriptionIsCanceling(subscription),
    stripeCurrentPeriodEnd: subscriptionEndsAt(subscription),
    ...(clearPending
      ? {
          pendingPlan: null,
          pendingBillingPeriod: null,
          pendingPlanEffectiveAt: null,
        }
      : {}),
    ...(options.clearOverride ? { planOverride: false } : {}),
  });
}

async function ensureCustomer(
  stripe: Stripe,
  row: BillingUserRow,
): Promise<string> {
  if (row.stripeCustomerId) {
    let existing: Stripe.Customer | Stripe.DeletedCustomer | null = null;
    try {
      existing = await stripe.customers.retrieve(row.stripeCustomerId);
    } catch (error) {
      // Missing customers (e.g. deleted from the Dashboard) are replaced below.
      if (!(error instanceof Stripe.errors.StripeInvalidRequestError)) {
        throw error;
      }
    }
    if (existing && !("deleted" in existing && existing.deleted)) {
      return existing.id;
    }
  }
  const customer = await stripe.customers.create({
    email: row.email,
    name: row.name,
    metadata: { userId: row.id, app: "charia" },
  });
  await db
    .update(user)
    .set({ stripeCustomerId: customer.id })
    .where(eq(user.id, row.id));
  return customer.id;
}

async function resolveLookupPriceId(
  stripe: Stripe,
  lookupKey: string,
): Promise<string> {
  const prices = await stripe.prices.list({
    lookup_keys: [lookupKey],
    limit: 1,
    active: true,
  });
  const price = prices.data[0];
  if (!price) {
    throw new Error(
      `Stripe price ${lookupKey} was not found. Create the Charia prices in this Stripe account.`,
    );
  }
  return price.id;
}

async function resolvePriceId(
  stripe: Stripe,
  tier: InkTierId,
  period: PaidPeriod,
): Promise<string> {
  return resolveLookupPriceId(stripe, lookupKeyFor(tier, period));
}

/** `POST /api/billing/checkout` — start a Checkout session or switch plans. */
export async function createCheckout(request: Request): Promise<Response> {
  const session = await auth.api.getSession({ headers: request.headers });
  const userId = session?.user?.id;
  if (!userId) return json({ error: "Sign in to change plans." }, 401);

  const stripe = stripeClient();
  if (!stripe) {
    return json(
      { error: "Billing is not configured on this server." },
      503,
    );
  }

  const body = (await readJson(request)) as
    | { plan?: unknown; billingPeriod?: unknown }
    | undefined;
  const tier = normalizeInkTier(body?.plan);
  const period =
    typeof body?.billingPeriod === "string" &&
    PAID_PERIODS.has(body.billingPeriod)
      ? (body.billingPeriod as PaidPeriod)
      : null;
  if (!PAID_TIERS.has(tier) || !period) {
    return json({ error: "Choose a paid plan and billing period." }, 400);
  }

  const row = await billingUserFor(userId);
  if (!row) return json({ error: "Account not found." }, 404);

  try {
    const priceId = await resolvePriceId(stripe, tier, period);
    const customerId = await ensureCustomer(stripe, row);

    // Already subscribed: switch the existing subscription instead of creating
    // a second one. This also handles Monthly ↔ Weekly changes.
    if (row.stripeSubscriptionId) {
      let existing: Stripe.Subscription | null = null;
      try {
        existing = await stripe.subscriptions.retrieve(
          row.stripeSubscriptionId,
        );
      } catch (error) {
        if (!(error instanceof Stripe.errors.StripeInvalidRequestError)) {
          throw error;
        }
      }
      if (existing) {
        const activeStatus =
          existing.status === "active" ||
          existing.status === "trialing" ||
          existing.status === "past_due";
        const item = existing.items.data[0];
        if (activeStatus && item) {
          const currentTier = normalizeInkTier(row.plan);
          const currentPeriod = normalizePeriod(row.billingPeriod);

          if (row.planOverride) {
            // Admin pinned this account's plan, so any plan picked in the UI is
            // a fresh self-service purchase: end the old subscription (no more
            // charges) and fall through to a new Checkout payment page.
            await releaseSubscriptionSchedule(stripe, existing);
            await stripe.subscriptions.cancel(existing.id);
            await setUserBilling(userId, {
              plan: currentTier,
              billingPeriod: currentPeriod,
              stripeCustomerId: customerId,
              stripeSubscriptionId: null,
              stripeCancelAtPeriodEnd: false,
              stripeCurrentPeriodEnd: null,
            });
          } else {
          const existingPlan = await parseSubscriptionPlan(stripe, existing);
          const rankTier = existingPlan?.tier ?? currentTier;
          const rankPeriod = existingPlan?.period ?? currentPeriod;
          const isDowngrade =
            planRank(tier, period) < planRank(rankTier, rankPeriod);

          if (isDowngrade) {
            let live = existing;
            const clearCancel = resumeUpdateParams(existing);
            if (Object.keys(clearCancel).length > 0) {
              live = await stripe.subscriptions.update(existing.id, clearCancel);
            }
            const effectiveAt = await scheduleDowngrade(
              stripe,
              live,
              priceId,
              { ...existing.metadata, userId, plan: tier, period },
            );
            await setUserBilling(userId, {
              plan: currentTier,
              billingPeriod: currentPeriod,
              stripeCustomerId: customerId,
              stripeSubscriptionId: existing.id,
              stripeCancelAtPeriodEnd: false,
              stripeCurrentPeriodEnd: subscriptionEndsAt(live),
              pendingPlan: tier,
              pendingBillingPeriod: period,
              pendingPlanEffectiveAt: effectiveAt,
              planOverride: false,
            });
            return json({
              updated: true,
              scheduled: true,
              plan: tier,
              period,
              effectiveAt: effectiveAt.toISOString(),
            });
          }

          // Upgrade: the user must pay the prorated difference before the new
          // tier unlocks. When there is a charge, send them to a hosted Stripe
          // Checkout payment page; the webhook applies the plan change once
          // payment is confirmed. A zero-due upgrade can be applied directly.
          const preview = await stripe.invoices.createPreview({
            customer: customerId,
            subscription: existing.id,
            subscription_details: {
              items: [{ id: item.id, price: priceId, quantity: 1 }],
              proration_behavior: "always_invoice",
            },
          });
          const amountDue = preview.amount_due;
          if (amountDue > 0) {
            const base = appBaseUrl();
            const upgradeMeta = {
              kind: "plan_upgrade",
              userId,
              plan: tier,
              period,
              subscriptionId: existing.id,
            };
            const checkout = await stripe.checkout.sessions.create({
              mode: "payment",
              customer: customerId,
              line_items: [
                {
                  price_data: {
                    currency: preview.currency,
                    product_data: {
                      name: `${INK_TIERS[tier].name} upgrade (prorated ${
                        period === "weekly" ? "weekly" : "monthly"
                      })`,
                    },
                    unit_amount: amountDue,
                  },
                  quantity: 1,
                },
              ],
              client_reference_id: userId,
              metadata: upgradeMeta,
              payment_intent_data: { metadata: upgradeMeta },
              success_url: `${base}/subscription?checkout=success&plan=${tier}&period=${period}`,
              cancel_url: `${base}/subscription?checkout=cancel`,
            });
            if (!checkout.url) {
              return json(
                { error: "Stripe did not return a checkout URL." },
                500,
              );
            }
            return json({ url: checkout.url });
          }
          await applyPlanUpgrade(stripe, {
            userId,
            subscriptionId: existing.id,
            tier,
            period,
          });
          return json({ updated: true, scheduled: false });
          }
        }
      }
    }

    const base = appBaseUrl();
    const checkout = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer: customerId,
      line_items: [{ price: priceId, quantity: 1 }],
      allow_promotion_codes: true,
      client_reference_id: userId,
      metadata: { userId, plan: tier, period },
      subscription_data: {
        metadata: { userId, plan: tier, period },
      },
      success_url: `${base}/subscription?checkout=success`,
      cancel_url: `${base}/subscription?checkout=cancel`,
    });

    if (!checkout.url) {
      return json({ error: "Stripe did not return a checkout URL." }, 500);
    }
    return json({ url: checkout.url });
  } catch (error) {
    console.error("[billing] checkout failed", error);
    return json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Could not start checkout.",
      },
      500,
    );
  }
}

/** `POST /api/billing/preview-change` — proration preview before an upgrade. */
export async function previewPlanChange(request: Request): Promise<Response> {
  const session = await auth.api.getSession({ headers: request.headers });
  const userId = session?.user?.id;
  if (!userId) return json({ error: "Sign in to change plans." }, 401);

  const stripe = stripeClient();
  if (!stripe) {
    return json({ error: "Billing is not configured on this server." }, 503);
  }

  const body = (await readJson(request)) as
    | { plan?: unknown; billingPeriod?: unknown }
    | undefined;
  const tier = normalizeInkTier(body?.plan);
  const period =
    typeof body?.billingPeriod === "string" &&
    PAID_PERIODS.has(body.billingPeriod)
      ? (body.billingPeriod as PaidPeriod)
      : null;
  if (!PAID_TIERS.has(tier) || !period) {
    return json({ error: "Choose a paid plan and billing period." }, 400);
  }

  const row = await billingUserFor(userId);
  if (!row) return json({ error: "Account not found." }, 404);

  try {
    // Admin-pinned plans are not backed by the existing Stripe subscription;
    // the user must go through a fresh paid Checkout.
    if (row.planOverride) return json({ change: "new" });
    const existing = await currentSubscription(stripe, row);
    const active =
      existing &&
      (existing.status === "active" ||
        existing.status === "trialing" ||
        existing.status === "past_due");
    if (!existing || !active) return json({ change: "new" });

    const currentTier = normalizeInkTier(row.plan);
    const currentPeriod = normalizePeriod(row.billingPeriod);
    const targetRank = planRank(tier, period);
    const currentRank = planRank(currentTier, currentPeriod);
    if (targetRank === currentRank) return json({ change: "same" });
    if (targetRank < currentRank) {
      return json({
        change: "downgrade",
        effectiveAt: subscriptionEndsAt(existing)?.toISOString() ?? null,
      });
    }

    const priceId = await resolveLookupPriceId(stripe, lookupKeyFor(tier, period));
    const item = existing.items.data[0];
    let amountDue: number | null = null;
    let currency: string | null = null;
    if (item && row.stripeCustomerId) {
      try {
        const preview = await stripe.invoices.createPreview({
          customer: row.stripeCustomerId,
          subscription: existing.id,
          subscription_details: {
            items: [{ id: item.id, price: priceId, quantity: 1 }],
            proration_behavior: "always_invoice",
          },
        });
        amountDue = preview.amount_due;
        currency = preview.currency;
      } catch (error) {
        // The preview is best-effort; the confirm dialog can still explain
        // that the prorated difference is charged today.
        console.error("[billing] proration preview failed", error);
      }
    }
    return json({ change: "upgrade", amountDue, currency });
  } catch (error) {
    console.error("[billing] preview-change failed", error);
    return json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Could not preview the plan change.",
      },
      500,
    );
  }
}

/** `POST /api/billing/ink-refill` — one-time Ink Refill pack purchase. */
export async function createInkRefillCheckout(
  request: Request,
): Promise<Response> {
  const session = await auth.api.getSession({ headers: request.headers });
  const userId = session?.user?.id;
  if (!userId) return json({ error: "Sign in to refill your Ink Well." }, 401);

  const stripe = stripeClient();
  if (!stripe) {
    return json({ error: "Billing is not configured on this server." }, 503);
  }

  const body = (await readJson(request)) as { pack?: unknown } | undefined;
  const pack = getInkRefillPack(body?.pack);
  if (!pack) return json({ error: "Choose an Ink Refill pack." }, 400);

  const row = await billingUserFor(userId);
  if (!row) return json({ error: "Account not found." }, 404);

  try {
    const priceId = await resolveLookupPriceId(stripe, pack.lookupKey);
    const customerId = await ensureCustomer(stripe, row);
    const base = appBaseUrl();
    const checkout = await stripe.checkout.sessions.create({
      mode: "payment",
      customer: customerId,
      line_items: [{ price: priceId, quantity: 1 }],
      metadata: {
        kind: "ink_refill",
        userId,
        pack: pack.id,
        drops: String(pack.drops),
      },
      success_url: `${base}/subscription?ink=success`,
      cancel_url: `${base}/subscription?ink=cancel`,
    });
    if (!checkout.url) {
      return json({ error: "Stripe did not return a checkout URL." }, 500);
    }
    return json({ url: checkout.url });
  } catch (error) {
    console.error("[billing] ink refill checkout failed", error);
    return json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Could not start the Ink Refill checkout.",
      },
      500,
    );
  }
}

/** `POST /api/billing/portal` — open the Stripe customer portal. */
export async function createPortalSession(
  request: Request,
): Promise<Response> {
  const session = await auth.api.getSession({ headers: request.headers });
  const userId = session?.user?.id;
  if (!userId) return json({ error: "Sign in to manage billing." }, 401);

  const stripe = stripeClient();
  if (!stripe) {
    return json({ error: "Billing is not configured on this server." }, 503);
  }

  const row = await billingUserFor(userId);
  if (!row) return json({ error: "Account not found." }, 404);
  if (!row.stripeCustomerId) {
    return json(
      { error: "You do not have a billing account yet." },
      400,
    );
  }

  try {
    const customer = await stripe.customers.retrieve(row.stripeCustomerId);
    if ("deleted" in customer && customer.deleted) {
      await db
        .update(user)
        .set({
          plan: "free",
          billingPeriod: "monthly",
          stripeCustomerId: null,
          stripeSubscriptionId: null,
          stripeCancelAtPeriodEnd: false,
          stripeCurrentPeriodEnd: null,
        })
        .where(eq(user.id, userId));
      await getInkStateForUser(userId);
      return json(
        {
          error:
            "Your billing account is no longer active. Choose a plan to start a new subscription.",
        },
        400,
      );
    }

    const portal = await stripe.billingPortal.sessions.create({
      customer: row.stripeCustomerId,
      return_url: `${appBaseUrl()}/subscription`,
    });
    return json({ url: portal.url });
  } catch (error) {
    console.error("[billing] portal failed", error);
    if (error instanceof Stripe.errors.StripeInvalidRequestError) {
      return json(
        {
          error:
            "Your billing account is no longer active. Choose a plan to start a new subscription.",
        },
        400,
      );
    }
    return json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Could not open the billing portal.",
      },
      500,
    );
  }
}

/**
 * Switch an existing subscription to a higher tier without creating another
 * proration invoice — used after a successful Checkout payment for the
 * prorated difference, and for zero-due upgrades.
 */
async function applyPlanUpgrade(
  stripe: Stripe,
  upgrade: {
    userId: string;
    subscriptionId: string;
    tier: InkTierId;
    period: PaidPeriod;
  },
): Promise<void> {
  const priceId = await resolvePriceId(stripe, upgrade.tier, upgrade.period);
  const subscription = await stripe.subscriptions.retrieve(
    upgrade.subscriptionId,
  );
  const item = subscription.items.data[0];
  if (!item) {
    throw new Error("Subscription has no price item to upgrade.");
  }
  await releaseSubscriptionSchedule(stripe, subscription);
  const updated = await stripe.subscriptions.update(subscription.id, {
    items: [{ id: item.id, price: priceId }],
    metadata: {
      ...subscription.metadata,
      userId: upgrade.userId,
      plan: upgrade.tier,
      period: upgrade.period,
    },
    proration_behavior: "none",
    ...resumeUpdateParams(subscription),
  });
  await applySubscription(stripe, updated, {
    clearPending: true,
    clearOverride: true,
  });
}

/**
 * Apply an admin plan change to the user's existing Stripe subscription so the
 * two stay in sync. Downgrading to free cancels the subscription immediately
 * (no more billing); a paid tier change swaps the price without proration.
 * Returns the Stripe bookkeeping fields to merge into the admin DB update.
 */
export async function syncAdminPlanToStripe(params: {
  userId: string;
  subscriptionId: string;
  tier: InkTierId;
  period: PaidPeriod;
}): Promise<{
  stripeSubscriptionId: string | null;
  stripeCancelAtPeriodEnd: boolean;
  stripeCurrentPeriodEnd: Date | null;
} | null> {
  const stripe = stripeClient();
  if (!stripe) return null;
  let subscription: Stripe.Subscription;
  try {
    subscription = await stripe.subscriptions.retrieve(params.subscriptionId);
  } catch (error) {
    if (error instanceof Stripe.errors.StripeInvalidRequestError) {
      return {
        stripeSubscriptionId: null,
        stripeCancelAtPeriodEnd: false,
        stripeCurrentPeriodEnd: null,
      };
    }
    throw error;
  }
  if (
    subscription.status === "canceled" ||
    subscription.status === "incomplete_expired"
  ) {
    return {
      stripeSubscriptionId: null,
      stripeCancelAtPeriodEnd: false,
      stripeCurrentPeriodEnd: null,
    };
  }
  await releaseSubscriptionSchedule(stripe, subscription);
  if (params.tier === "free") {
    await stripe.subscriptions.cancel(subscription.id);
    return {
      stripeSubscriptionId: null,
      stripeCancelAtPeriodEnd: false,
      stripeCurrentPeriodEnd: null,
    };
  }
  const priceId = await resolvePriceId(stripe, params.tier, params.period);
  const item = subscription.items.data[0];
  if (!item) throw new Error("Subscription has no price item to update.");
  const updated = await stripe.subscriptions.update(subscription.id, {
    items: [{ id: item.id, price: priceId }],
    metadata: {
      ...subscription.metadata,
      userId: params.userId,
      plan: params.tier,
      period: params.period,
    },
    proration_behavior: "none",
    ...resumeUpdateParams(subscription),
  });
  return {
    stripeSubscriptionId: updated.id,
    stripeCancelAtPeriodEnd: subscriptionIsCanceling(updated),
    stripeCurrentPeriodEnd: subscriptionEndsAt(updated),
  };
}

/** Complete a paid upgrade Checkout session (webhook side). */
async function fulfillPlanUpgrade(
  stripe: Stripe,
  checkout: Stripe.Checkout.Session,
): Promise<void> {
  const metadata = checkout.metadata ?? {};
  const userId =
    typeof metadata.userId === "string" ? metadata.userId : null;
  const subscriptionId =
    typeof metadata.subscriptionId === "string"
      ? metadata.subscriptionId
      : null;
  const tier = normalizeInkTier(metadata.plan);
  const period: PaidPeriod =
    metadata.period === "weekly" ? "weekly" : "monthly";
  if (!userId || !subscriptionId || !PAID_TIERS.has(tier)) {
    console.error("[billing] plan_upgrade metadata missing", checkout.id);
    return;
  }
  await applyPlanUpgrade(stripe, { userId, subscriptionId, tier, period });
}

/** `POST /api/billing/webhook` — Stripe subscription source of truth. */
export async function handleBillingWebhook(
  request: Request,
): Promise<Response> {
  const stripe = stripeClient();
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!stripe || !secret) {
    return json({ error: "Billing webhook is not configured." }, 503);
  }

  const signature = request.headers.get("stripe-signature");
  if (!signature) {
    return json({ error: "Missing Stripe signature." }, 400);
  }

  const rawBody = await request.text();
  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(
      rawBody,
      signature,
      secret,
    );
  } catch (error) {
    console.error(
      "[billing] invalid webhook signature:",
      error instanceof Error ? error.message : String(error),
    );
    return json({ error: "Invalid webhook signature." }, 400);
  }

  const [alreadyProcessed] = await db
    .select({ id: stripeWebhookEvents.id })
    .from(stripeWebhookEvents)
    .where(eq(stripeWebhookEvents.id, event.id))
    .limit(1);
  if (alreadyProcessed) {
    return json({ received: true, duplicate: true });
  }

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const checkout = event.data.object;
        if (checkout.metadata?.kind === "plan_upgrade") {
          if (
            checkout.payment_status === "paid" ||
            checkout.payment_status === "no_payment_required"
          ) {
            await fulfillPlanUpgrade(stripe, checkout);
          }
          break;
        }
        if (checkout.metadata?.kind === "ink_refill") {
          if (
            checkout.payment_status === "paid" ||
            checkout.payment_status === "no_payment_required"
          ) {
            const pack = getInkRefillPack(checkout.metadata.pack);
            const refillUserId =
              typeof checkout.metadata.userId === "string"
                ? checkout.metadata.userId
                : null;
            if (pack && refillUserId) {
              await creditInkDrops(refillUserId, pack.drops);
            } else {
              console.error(
                "[billing] ink refill metadata missing",
                checkout.id,
              );
            }
          }
          break;
        }
        const subscriptionId =
          typeof checkout.subscription === "string"
            ? checkout.subscription
            : checkout.subscription?.id;
        if (subscriptionId) {
          const subscription = await stripe.subscriptions.retrieve(
            subscriptionId,
          );
          if (
            typeof checkout.metadata?.userId === "string" &&
            !subscription.metadata?.userId
          ) {
            await stripe.subscriptions.update(subscriptionId, {
              metadata: {
                ...subscription.metadata,
                userId: checkout.metadata.userId,
              },
            });
            subscription.metadata = {
              ...subscription.metadata,
              userId: checkout.metadata.userId,
            };
          }
          await applySubscription(stripe, subscription, {
            clearOverride: true,
          });
        }
        break;
      }
      case "checkout.session.async_payment_succeeded": {
        const checkout = event.data.object;
        if (checkout.metadata?.kind === "plan_upgrade") {
          await fulfillPlanUpgrade(stripe, checkout);
        }
        break;
      }
      case "customer.subscription.created":
      case "customer.subscription.updated":
      case "customer.subscription.deleted":
        await applySubscription(stripe, event.data.object);
        break;
      default:
        break;
    }
  } catch (error) {
    console.error("[billing] webhook handler failed", event.type, error);
    return json({ error: "Webhook processing failed." }, 500);
  }

  await db
    .insert(stripeWebhookEvents)
    .values({ id: event.id, type: event.type, processedAt: new Date() })
    .onConflictDoNothing();

  return json({ received: true });
}

/** Retrieve the user's live Stripe subscription, if any. */
async function currentSubscription(
  stripe: Stripe,
  row: BillingUserRow,
): Promise<Stripe.Subscription | null> {
  if (!row.stripeSubscriptionId) return null;
  try {
    return await stripe.subscriptions.retrieve(row.stripeSubscriptionId);
  } catch (error) {
    if (error instanceof Stripe.errors.StripeInvalidRequestError) return null;
    throw error;
  }
}

/** `POST /api/billing/cancel` — cancel at the end of the current period. */
export async function cancelSubscription(request: Request): Promise<Response> {
  const session = await auth.api.getSession({ headers: request.headers });
  const userId = session?.user?.id;
  if (!userId) return json({ error: "Sign in to manage billing." }, 401);

  const stripe = stripeClient();
  if (!stripe) {
    return json({ error: "Billing is not configured on this server." }, 503);
  }

  const row = await billingUserFor(userId);
  if (!row) return json({ error: "Account not found." }, 404);

  try {
    const subscription = await currentSubscription(stripe, row);
    if (!subscription) {
      return json({ error: "You do not have an active subscription." }, 400);
    }
    const active =
      subscription.status === "active" ||
      subscription.status === "trialing" ||
      subscription.status === "past_due";
    if (!active || subscriptionIsCanceling(subscription)) {
      return json(
        { error: "This subscription cannot be canceled right now." },
        400,
      );
    }
    await releaseSubscriptionSchedule(stripe, subscription);
    const updated = await stripe.subscriptions.update(subscription.id, {
      cancel_at_period_end: true,
    });
    await applySubscription(stripe, updated, {
      clearPending: true,
      clearOverride: true,
    });
    return json({
      ok: true,
      cancelAtPeriodEnd: true,
      currentPeriodEnd: subscriptionEndsAt(updated)?.toISOString() ?? null,
    });
  } catch (error) {
    console.error("[billing] cancel failed", error);
    return json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Could not cancel the subscription.",
      },
      500,
    );
  }
}

/** `POST /api/billing/resume` — undo a scheduled cancellation. */
export async function resumeSubscription(request: Request): Promise<Response> {
  const session = await auth.api.getSession({ headers: request.headers });
  const userId = session?.user?.id;
  if (!userId) return json({ error: "Sign in to manage billing." }, 401);

  const stripe = stripeClient();
  if (!stripe) {
    return json({ error: "Billing is not configured on this server." }, 503);
  }

  const row = await billingUserFor(userId);
  if (!row) return json({ error: "Account not found." }, 404);

  try {
    const subscription = await currentSubscription(stripe, row);
    if (!subscription) {
      return json({ error: "You do not have an active subscription." }, 400);
    }
    if (subscription.status === "canceled") {
      return json({ error: "This subscription has already ended." }, 400);
    }
    const resumeParams = resumeUpdateParams(subscription);
    const hasSchedule = Boolean(subscription.schedule);
    if (!hasSchedule && Object.keys(resumeParams).length === 0) {
      await applySubscription(stripe, subscription, {
        clearPending: true,
        clearOverride: true,
      });
      return json({
        ok: true,
        cancelAtPeriodEnd: false,
        currentPeriodEnd: subscriptionEndsAt(subscription)?.toISOString() ?? null,
      });
    }
    await releaseSubscriptionSchedule(stripe, subscription);
    const updated =
      Object.keys(resumeParams).length > 0
        ? await stripe.subscriptions.update(subscription.id, resumeParams)
        : subscription;
    await applySubscription(stripe, updated, {
      clearPending: true,
      clearOverride: true,
    });
    return json({
      ok: true,
      cancelAtPeriodEnd: false,
      currentPeriodEnd: subscriptionEndsAt(updated)?.toISOString() ?? null,
    });
  } catch (error) {
    console.error("[billing] resume failed", error);
    return json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Could not resume the subscription.",
      },
      500,
    );
  }
}

/** `GET /api/billing/summary` — payment method + invoice history for the UI. */
export async function getBillingSummary(request: Request): Promise<Response> {
  const session = await auth.api.getSession({ headers: request.headers });
  const userId = session?.user?.id;
  if (!userId) return json({ error: "Sign in to view billing." }, 401);

  const row = await billingUserFor(userId);
  if (!row) return json({ error: "Account not found." }, 404);

  const stripe = stripeClient();
  if (!stripe) {
    return json({ error: "Billing is not configured on this server." }, 503);
  }

  const base = {
    plan: normalizeInkTier(row.plan),
    billingPeriod: row.billingPeriod === "weekly" ? "weekly" : "monthly",
    cancelAtPeriodEnd: false,
    currentPeriodEnd: null as string | null,
    status: null as string | null,
    paymentMethod: null as {
      brand: string;
      last4: string;
      expMonth: number;
      expYear: number;
    } | null,
    invoices: [] as Array<{
      id: string;
      number: string | null;
      status: string | null;
      amountPaid: number;
      currency: string;
      created: number;
      hostedInvoiceUrl: string | null;
      invoicePdf: string | null;
    }>,
  };

  const resetToFree = async (clearCustomer = false): Promise<void> => {
    const customerId = clearCustomer ? null : row.stripeCustomerId;
    await setUserBilling(userId, {
      plan: "free",
      billingPeriod: "monthly",
      stripeCustomerId: customerId,
      stripeSubscriptionId: null,
      stripeCancelAtPeriodEnd: false,
      stripeCurrentPeriodEnd: null,
      pendingPlan: null,
      pendingBillingPeriod: null,
      pendingPlanEffectiveAt: null,
    });
    base.plan = "free";
    base.billingPeriod = "monthly";
    base.cancelAtPeriodEnd = false;
    base.currentPeriodEnd = null;
    base.status = null;
    base.paymentMethod = null;
  };

  // A paid local state with no Stripe customer cannot be real — unless an
  // admin deliberately pinned the plan locally.
  if (!row.stripeCustomerId) {
    if (
      !row.planOverride &&
      (normalizeInkTier(row.plan) !== "free" || row.pendingPlan)
    ) {
      await resetToFree();
    }
    return json({ billing: base });
  }

  try {
    let customerDeleted = false;
    try {
      const customer = await stripe.customers.retrieve(row.stripeCustomerId);
      if ("deleted" in customer && customer.deleted) customerDeleted = true;
    } catch (error) {
      if (error instanceof Stripe.errors.StripeInvalidRequestError) {
        customerDeleted = true;
      } else {
        throw error;
      }
    }
    if (customerDeleted) {
      if (!row.planOverride) await resetToFree(true);
      return json({ billing: base });
    }

    if (!row.stripeSubscriptionId) {
      if (
        !row.planOverride &&
        (normalizeInkTier(row.plan) !== "free" || row.pendingPlan)
      ) {
        await resetToFree();
      }
    } else {
    let subscription: Stripe.Subscription | null = null;
    try {
      subscription = await stripe.subscriptions.retrieve(
        row.stripeSubscriptionId,
        { expand: ["default_payment_method"] },
      );
    } catch (error) {
      if (!(error instanceof Stripe.errors.StripeInvalidRequestError)) {
        throw error;
      }
    }

    const paidStatuses = new Set(["active", "trialing", "past_due"]);
    const terminal = new Set(["canceled", "unpaid", "incomplete_expired"]);

    if (!subscription || terminal.has(subscription.status)) {
      if (
        !row.planOverride &&
        (normalizeInkTier(row.plan) !== "free" ||
          row.pendingPlan ||
          row.stripeSubscriptionId)
      ) {
        await resetToFree();
      }
      base.status = subscription?.status ?? null;
    } else if (paidStatuses.has(subscription.status)) {
      base.cancelAtPeriodEnd = subscriptionIsCanceling(subscription);
      base.currentPeriodEnd =
        subscriptionEndsAt(subscription)?.toISOString() ?? null;
      base.status = subscription.status;
      const pm = subscription.default_payment_method;
      if (pm && typeof pm !== "string" && pm.card) {
        base.paymentMethod = {
          brand: pm.card.brand,
          last4: pm.card.last4,
          expMonth: pm.card.exp_month,
          expYear: pm.card.exp_year,
        };
      }

      // Reconcile local state against Stripe (webhook might have been missed).
      // Skip when an admin explicitly pinned the plan locally.
      const parsed = row.planOverride
        ? null
        : await parseSubscriptionPlan(stripe, subscription);
      if (parsed) {
        const pending = await pendingFromSchedule(
          stripe,
          subscription,
          parsed,
        );
        const canceling = subscriptionIsCanceling(subscription);
        const endAt = subscriptionEndsAt(subscription);
        const rowPendingTier = row.pendingPlan
          ? normalizeInkTier(row.pendingPlan)
          : null;
        const rowPendingPeriod = row.pendingBillingPeriod
          ? normalizePeriod(row.pendingBillingPeriod)
          : null;
        const rowPendingEffective =
          row.pendingPlanEffectiveAt?.getTime() ?? null;
        const pendingMatches = pending
          ? rowPendingTier === pending.tier &&
            rowPendingPeriod === pending.period &&
            rowPendingEffective === pending.effectiveAt.getTime()
          : rowPendingTier === null;
        const endMatches =
          (row.stripeCurrentPeriodEnd?.getTime() ?? null) ===
          (endAt?.getTime() ?? null);
        const needsUpdate =
          normalizeInkTier(row.plan) !== parsed.tier ||
          normalizePeriod(row.billingPeriod) !== parsed.period ||
          Boolean(row.stripeCancelAtPeriodEnd) !== canceling ||
          !endMatches ||
          !pendingMatches ||
          row.stripeSubscriptionId !== subscription.id;
        if (needsUpdate) {
          await setUserBilling(userId, {
            plan: parsed.tier,
            billingPeriod: parsed.period,
            stripeCustomerId: row.stripeCustomerId,
            stripeSubscriptionId: subscription.id,
            stripeCancelAtPeriodEnd: canceling,
            stripeCurrentPeriodEnd: endAt,
            pendingPlan: pending?.tier ?? null,
            pendingBillingPeriod: pending?.period ?? null,
            pendingPlanEffectiveAt: pending?.effectiveAt ?? null,
          });
        }
        base.plan = parsed.tier;
        base.billingPeriod = parsed.period;
      }
    }
    }

    const invoices = await stripe.invoices.list({
      customer: row.stripeCustomerId,
      limit: 8,
    });
    base.invoices = invoices.data.map((invoice) => ({
      id: invoice.id,
      number: invoice.number ?? null,
      status: invoice.status ?? null,
      amountPaid: invoice.amount_paid,
      currency: invoice.currency,
      created: invoice.created,
      hostedInvoiceUrl: invoice.hosted_invoice_url ?? null,
      invoicePdf: invoice.invoice_pdf ?? null,
    }));

    return json({ billing: base });
  } catch (error) {
    console.error("[billing] summary failed", error);
    return json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Could not load billing details.",
      },
      500,
    );
  }
}
