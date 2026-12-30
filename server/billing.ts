import Stripe from "stripe";
import { eq } from "drizzle-orm";

import { normalizeInkTier, type InkTierId } from "../src/lib/ink.js";
import { auth } from "./auth.js";
import { db } from "./db/drizzle.js";
import { user } from "./db/schema.js";
import { readJson, json } from "./http.js";
import { getInkStateForUser } from "./ink.js";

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
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
}

async function billingUserFor(userId: string): Promise<BillingUserRow | null> {
  const [row] = await db
    .select({
      id: user.id,
      email: user.email,
      name: user.name,
      stripeCustomerId: user.stripeCustomerId,
      stripeSubscriptionId: user.stripeSubscriptionId,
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
  await db.update(user).set(patch).where(eq(user.id, userId));
  // Materialize the Ink Well transition immediately so upgrades fill the well
  // and downgrades clamp to the new ceiling without waiting for the next read.
  await getInkStateForUser(userId);
}

async function applySubscription(
  stripe: Stripe,
  subscription: Stripe.Subscription,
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

  const status = subscription.status;
  const paidStatuses = new Set(["active", "trialing", "past_due"]);

  if (status === "canceled" || status === "unpaid" || status === "incomplete_expired") {
    await setUserBilling(userId, {
      plan: "free",
      billingPeriod: "monthly",
      stripeCustomerId: customerId,
      stripeSubscriptionId: null,
    });
    return;
  }

  if (!paidStatuses.has(status)) {
    // incomplete / paused etc.: leave the user's current plan in place.
    return;
  }

  const item = subscription.items.data[0];
  const price = item?.price;
  let lookupKey = price?.lookup_key ?? null;
  if (!lookupKey && price?.id) {
    const resolved = await stripe.prices.retrieve(price.id);
    lookupKey = resolved.lookup_key ?? null;
  }
  const parsed = parseLookupKey(lookupKey);
  if (!parsed) {
    console.error(
      "[billing] subscription price has no Charia lookup key",
      subscription.id,
      price?.id,
    );
    return;
  }

  await setUserBilling(userId, {
    plan: parsed.tier,
    billingPeriod: parsed.period,
    stripeCustomerId: customerId,
    stripeSubscriptionId: subscription.id,
  });
}

async function ensureCustomer(
  stripe: Stripe,
  row: BillingUserRow,
): Promise<string> {
  if (row.stripeCustomerId) return row.stripeCustomerId;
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

async function resolvePriceId(
  stripe: Stripe,
  tier: InkTierId,
  period: PaidPeriod,
): Promise<string> {
  const lookupKey = lookupKeyFor(tier, period);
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
      const existing = await stripe.subscriptions.retrieve(
        row.stripeSubscriptionId,
      );
      const activeStatus =
        existing.status === "active" ||
        existing.status === "trialing" ||
        existing.status === "past_due";
      const item = existing.items.data[0];
      if (activeStatus && item) {
        await stripe.subscriptions.update(existing.id, {
          items: [{ id: item.id, price: priceId }],
          metadata: { ...existing.metadata, userId, plan: tier, period },
          proration_behavior: "create_prorations",
        });
        await setUserBilling(userId, {
          plan: tier,
          billingPeriod: period,
          stripeCustomerId: customerId,
          stripeSubscriptionId: existing.id,
        });
        return json({ updated: true });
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
    const portal = await stripe.billingPortal.sessions.create({
      customer: row.stripeCustomerId,
      return_url: `${appBaseUrl()}/subscription`,
    });
    return json({ url: portal.url });
  } catch (error) {
    console.error("[billing] portal failed", error);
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

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const checkout = event.data.object;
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
          await applySubscription(stripe, subscription);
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

  return json({ received: true });
}
