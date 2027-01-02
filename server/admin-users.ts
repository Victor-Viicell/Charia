import { eq, or, sql } from "drizzle-orm";
import { z } from "zod";

import {
  getInkTierPricing,
  normalizeBillingPeriod,
  normalizeInkTier,
} from "../src/lib/ink.js";
import { requireAdmin } from "./admin.js";
import { syncAdminPlanToStripe } from "./billing.js";
import { db } from "./db/drizzle.js";
import { user, bots, lorebooks, reports } from "./db/schema.js";
import { json, readJson } from "./http.js";
import { getInkStateForUser } from "./ink.js";
import { utapi } from "./uploadthing.js";

const planSchema = z.enum(["free", "starter", "pro", "ultra"]);
const billingPeriodSchema = z.enum(["monthly", "weekly"]);

const adminUserUpdateSchema = z.object({
  name: z.string().trim().min(1, "Name is required.").max(100).optional(),
  username: z
    .union([
      z
        .string()
        .trim()
        .min(2, "Username is too short.")
        .max(40, "Username is too long.")
        .regex(/^[a-zA-Z0-9_.-]+$/, "Use letters, numbers, _ . or - only."),
      z.literal(""),
      z.null(),
    ])
    .optional(),
  email: z.email("Enter a valid email.").optional(),
  plan: planSchema.optional(),
  billingPeriod: billingPeriodSchema.optional(),
  planOverride: z.boolean().optional(),
  inkBalance: z.number().finite().min(0).max(100_000_000).optional(),
  inkMaxCapacity: z.number().int().min(1).max(100_000_000).optional(),
  inkRegenPerMin: z.number().finite().min(0).max(1_000_000).optional(),
  stripeCustomerId: z.string().trim().max(200).nullable().optional(),
  stripeSubscriptionId: z.string().trim().max(200).nullable().optional(),
  stripeCancelAtPeriodEnd: z.boolean().optional(),
  banned: z.boolean().optional(),
});

type UserRow = typeof user.$inferSelect;

async function findUser(idOrUsername: string): Promise<UserRow | null> {
  const key = idOrUsername.trim();
  if (!key) return null;
  const [row] = await db
    .select()
    .from(user)
    .where(
      sql`${user.id} = ${key} or lower(${user.username}) = ${key.toLowerCase()}`,
    )
    .limit(1);
  return row ?? null;
}

async function serializeUser(row: UserRow): Promise<Record<string, unknown>> {
  const state = await getInkStateForUser(row.id).catch(() => null);
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    username: row.username,
    image: row.image,
    plan: normalizeInkTier(row.plan),
    billingPeriod: normalizeBillingPeriod(row.billingPeriod),
    inkBalance: state?.balance ?? row.inkBalance,
    inkMaxCapacity: state?.capacity ?? row.inkMaxCapacity,
    inkRegenPerMin: state?.regenPerMinute ?? row.inkRegenPerMin,
    inkLastUpdatedAt: row.inkLastUpdatedAt?.getTime() ?? null,
    createdAt: row.createdAt.getTime(),
    stripeCustomerId: row.stripeCustomerId,
    stripeSubscriptionId: row.stripeSubscriptionId,
    stripeCancelAtPeriodEnd: row.stripeCancelAtPeriodEnd,
    stripeCurrentPeriodEnd: row.stripeCurrentPeriodEnd?.getTime() ?? null,
    pendingPlan: row.pendingPlan,
    pendingBillingPeriod: row.pendingBillingPeriod,
    pendingPlanEffectiveAt: row.pendingPlanEffectiveAt?.getTime() ?? null,
    planOverride: row.planOverride,
    emailVerified: row.emailVerified,
    banned: row.banned,
  };
}

/** `GET /api/admin/users/:id` — full account record for staff. */
export async function adminGetUser(
  request: Request,
  idOrUsername: string,
): Promise<Response> {
  const guard = await requireAdmin(request);
  if (!guard.ok) return guard.response;

  const row = await findUser(idOrUsername);
  if (!row) return json({ error: "User not found." }, 404);
  return json({ user: await serializeUser(row) });
}

/** `PATCH /api/admin/users/:id` — edit profile, tier, and Ink Well values. */
export async function adminUpdateUser(
  request: Request,
  idOrUsername: string,
): Promise<Response> {
  const guard = await requireAdmin(request);
  if (!guard.ok) return guard.response;

  const existing = await findUser(idOrUsername);
  if (!existing) return json({ error: "User not found." }, 404);

  const parsed = adminUserUpdateSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return json(
      { error: parsed.error.issues[0]?.message ?? "Invalid user update." },
      400,
    );
  }
  const data = parsed.data;

  // Reconcile the lazy well before overriding it so manual edits start from
  // the balance the user actually has right now.
  const currentState = await getInkStateForUser(existing.id).catch(() => null);
  const currentBalance = currentState?.balance ?? existing.inkBalance;
  const currentCapacity =
    currentState?.capacity ??
    (existing.inkMaxCapacity > 0
      ? existing.inkMaxCapacity
      : getInkTierPricing(existing.plan, existing.billingPeriod).maxCapacity);
  const currentRegen =
    currentState?.regenPerMinute ??
    (existing.inkRegenPerMin > 0
      ? existing.inkRegenPerMin
      : getInkTierPricing(existing.plan, existing.billingPeriod)
          .regenPerMinute);

  const nextPlan = data.plan ?? existing.plan ?? "free";
  const nextPeriod =
    data.billingPeriod ?? existing.billingPeriod ?? "monthly";
  const planChanged =
    normalizeInkTier(nextPlan) !== normalizeInkTier(existing.plan) ||
    normalizeBillingPeriod(nextPeriod) !==
      normalizeBillingPeriod(existing.billingPeriod);
  const pricing = getInkTierPricing(nextPlan, nextPeriod);

  // Keep the user's live Stripe subscription in sync with the manual plan
  // change: free cancels it (no more charges), paid tiers swap the price.
  let stripeSync: Awaited<ReturnType<typeof syncAdminPlanToStripe>> = null;
  if (
    planChanged &&
    existing.stripeSubscriptionId &&
    data.stripeSubscriptionId === undefined
  ) {
    try {
      stripeSync = await syncAdminPlanToStripe({
        userId: existing.id,
        subscriptionId: existing.stripeSubscriptionId,
        tier: normalizeInkTier(nextPlan),
        period: normalizeBillingPeriod(nextPeriod),
      });
    } catch (error) {
      return json(
        {
          error:
            error instanceof Error
              ? `Could not update the Stripe subscription: ${error.message}`
              : "Could not update the Stripe subscription.",
        },
        502,
      );
    }
  }

  const patch: Partial<UserRow> = {};
  if (data.name !== undefined) patch.name = data.name;
  if (data.username !== undefined) {
    patch.username = data.username ? data.username : null;
  }
  if (data.email !== undefined) patch.email = data.email.toLowerCase();
  if (data.plan !== undefined) {
    patch.plan = data.plan;
    // A manual tier override replaces any scheduled Stripe plan change.
    patch.pendingPlan = null;
    patch.pendingBillingPeriod = null;
    patch.pendingPlanEffectiveAt = null;
  }
  if (data.billingPeriod !== undefined) patch.billingPeriod = data.billingPeriod;
  // Changing the tier/period by hand pins the plan locally so Stripe
  // reconciliation (billing summary, webhooks) cannot revert the downgrade.
  if (planChanged) {
    patch.planOverride = data.planOverride ?? true;
    patch.pendingPlan = null;
    patch.pendingBillingPeriod = null;
    patch.pendingPlanEffectiveAt = null;
  } else if (data.planOverride !== undefined) {
    patch.planOverride = data.planOverride;
  }
  if (data.stripeCustomerId !== undefined) {
    patch.stripeCustomerId = data.stripeCustomerId;
  }
  if (data.stripeSubscriptionId !== undefined) {
    patch.stripeSubscriptionId = data.stripeSubscriptionId;
  }
  if (data.stripeCancelAtPeriodEnd !== undefined) {
    patch.stripeCancelAtPeriodEnd = data.stripeCancelAtPeriodEnd;
  }
  if (stripeSync) {
    patch.stripeSubscriptionId = stripeSync.stripeSubscriptionId;
    patch.stripeCancelAtPeriodEnd = stripeSync.stripeCancelAtPeriodEnd;
    patch.stripeCurrentPeriodEnd = stripeSync.stripeCurrentPeriodEnd;
  }
  if (data.banned !== undefined) patch.banned = data.banned;

  const touchesInk =
    data.plan !== undefined ||
    data.billingPeriod !== undefined ||
    data.inkBalance !== undefined ||
    data.inkMaxCapacity !== undefined ||
    data.inkRegenPerMin !== undefined;
  if (touchesInk) {
    patch.inkBalance = data.inkBalance ?? currentBalance;
    patch.inkMaxCapacity =
      data.inkMaxCapacity ??
      (planChanged ? pricing.maxCapacity : Math.round(currentCapacity));
    patch.inkRegenPerMin =
      data.inkRegenPerMin ??
      (planChanged ? pricing.regenPerMinute : currentRegen);
    // Freeze the lazy well at the values just written.
    patch.inkLastUpdatedAt = new Date();
  }

  let updated: UserRow | undefined;
  try {
    [updated] = await db
      .update(user)
      .set(patch)
      .where(eq(user.id, existing.id))
      .returning();
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (/unique/i.test(message)) {
      return json(
        { error: "That email or username is already in use." },
        409,
      );
    }
    return json({ error: "Could not save the user. Please try again." }, 500);
  }
  if (!updated) return json({ error: "User not found." }, 404);

  return json({ user: await serializeUser(updated) });
}

/** `DELETE /api/admin/users/:id` — remove an account and all owned content. */
export async function adminDeleteUser(
  request: Request,
  idOrUsername: string,
): Promise<Response> {
  const guard = await requireAdmin(request);
  if (!guard.ok) return guard.response;

  const existing = await findUser(idOrUsername);
  if (!existing) return json({ error: "User not found." }, 404);
  if (existing.id === guard.user.id) {
    return json(
      { error: "You can't delete your own admin account here." },
      400,
    );
  }

  await db.delete(user).where(eq(user.id, existing.id));

  const [reportRows, botRows, lorebookRows] = await Promise.all([
    db
      .select({ images: reports.images })
      .from(reports)
      .where(
        or(
          eq(reports.reporterId, existing.id),
          eq(reports.targetUserId, existing.id),
        ),
      ),
    db
      .select({ avatarKey: bots.avatarKey })
      .from(bots)
      .where(eq(bots.ownerId, existing.id)),
    db
      .select({ avatarKey: lorebooks.avatarKey })
      .from(lorebooks)
      .where(eq(lorebooks.ownerId, existing.id)),
  ]);
  const keys = [
    ...reportRows.flatMap((row) =>
      (row.images ?? []).map((image) => image.key),
    ),
    ...botRows.flatMap((row) => (row.avatarKey ? [row.avatarKey] : [])),
    ...lorebookRows.flatMap((row) =>
      row.avatarKey ? [row.avatarKey] : [],
    ),
  ];
  if (keys.length > 0) {
    await utapi.deleteFiles(keys).catch(() => undefined);
  }
  return json({ ok: true });
}
