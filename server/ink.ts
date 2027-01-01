import { eq } from "drizzle-orm";

import {
  calculateInkCost,
  currentInkBalance,
  getInkTierPricing,
  inferInkTierFromCapacity,
  normalizeInkUsage,
  secondsUntilInk,
  type InkState,
  type InkTierPricing,
  type InkUsage,
} from "../src/lib/ink.js";
import { auth } from "./auth.js";
import { db } from "./db/drizzle.js";
import { user } from "./db/schema.js";
import { json } from "./http.js";

interface InkUserRow {
  id: string;
  plan: string | null;
  billingPeriod: string | null;
  inkBalance: number;
  inkMaxCapacity: number;
  inkRegenPerMin: number;
  inkLastUpdatedAt: Date | null;
}

const INK_COLUMNS = {
  id: user.id,
  plan: user.plan,
  billingPeriod: user.billingPeriod,
  inkBalance: user.inkBalance,
  inkMaxCapacity: user.inkMaxCapacity,
  inkRegenPerMin: user.inkRegenPerMin,
  inkLastUpdatedAt: user.inkLastUpdatedAt,
};

async function inkRowFor(userId: string): Promise<InkUserRow | null> {
  const [row] = await db
    .select(INK_COLUMNS)
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  return row ?? null;
}

function nextBalanceForChange(
  pricing: InkTierPricing,
  storedCapacity: number,
  current: number,
): number {
  // Same tier with a Monthly ↔ Weekly switch is an interval change: never fill.
  // A cross-tier increase (new max > old max) is an upgrade: fill to the new
  // capacity AND carry over the remaining Ink from the old tier as a bonus, so
  // no ink the user already had is lost on upgrade.
  // Everything else (downgrade, renewal, same-tier switch) keeps the current
  // lazy balance, clamped to the new ceiling.
  const previousTier = inferInkTierFromCapacity(storedCapacity);
  const sameTier = previousTier !== null && previousTier === pricing.tier.id;
  const upgraded =
    !sameTier && storedCapacity > 0 && pricing.maxCapacity > storedCapacity;
  // Any balance above the old capacity came from paid Ink Refill top-ups, so
  // preserve it across plan/period changes instead of clamping it away.
  const overflow =
    storedCapacity > 0 ? Math.max(0, current - storedCapacity) : 0;
  if (upgraded) {
    // Bonus rule: remaining ink on the old tier (up to and beyond its capacity)
    // is added on top of the new tier's full well.
    const remainingFromOldTier = Math.max(0, current - overflow);
    return pricing.maxCapacity + remainingFromOldTier + overflow;
  }
  return Math.min(pricing.maxCapacity, Math.max(0, current)) + overflow;
}

function stateFrom(
  pricing: InkTierPricing,
  balance: number,
  now: Date,
): InkState {
  return {
    tier: pricing.tier.id,
    tierName: pricing.tier.name,
    billingPeriod: pricing.billingPeriod,
    balance: Math.max(0, balance),
    capacity: pricing.maxCapacity,
    regenPerMinute: pricing.regenPerMinute,
    lastUpdatedAt: now.getTime(),
    maxContext: pricing.maxContext,
    maxTokens: pricing.maxTokens,
    priceUsd: pricing.priceUsd,
  };
}

/** Current lazy Ink state, reconciling tier/billing-period changes. */
export async function getInkStateForUser(
  userId: string,
  now: Date = new Date(),
): Promise<InkState | null> {
  const row = await inkRowFor(userId);
  if (!row) return null;
  const pricing = getInkTierPricing(row.plan, row.billingPeriod);
  const storedLast = row.inkLastUpdatedAt?.getTime() ?? 0;

  if (storedLast <= 0) {
    // First read for this account: start with a full well.
    await db
      .update(user)
      .set({
        inkBalance: pricing.maxCapacity,
        inkMaxCapacity: pricing.maxCapacity,
        inkRegenPerMin: pricing.regenPerMinute,
        inkLastUpdatedAt: now,
      })
      .where(eq(user.id, userId));
    return stateFrom(pricing, pricing.maxCapacity, now);
  }

  const storedCapacity =
    row.inkMaxCapacity > 0 ? row.inkMaxCapacity : pricing.maxCapacity;
  const storedRegen =
    row.inkRegenPerMin > 0 ? row.inkRegenPerMin : pricing.regenPerMinute;
  const current = currentInkBalance(
    row.inkBalance,
    storedCapacity,
    storedRegen,
    storedLast,
    now.getTime(),
  );

  if (
    row.inkMaxCapacity !== pricing.maxCapacity ||
    row.inkRegenPerMin !== pricing.regenPerMinute
  ) {
    // Plan or billing period changed since last write: apply new well settings.
    const nextBalance = nextBalanceForChange(pricing, storedCapacity, current);
    await db
      .update(user)
      .set({
        inkBalance: nextBalance,
        inkMaxCapacity: pricing.maxCapacity,
        inkRegenPerMin: pricing.regenPerMinute,
        inkLastUpdatedAt: now,
      })
      .where(eq(user.id, userId));
    return stateFrom(pricing, nextBalance, now);
  }

  return stateFrom(pricing, current, now);
}

/** `GET /api/ink` — lazy current Ink Well state for the signed-in user. */
export async function getInk(request: Request): Promise<Response> {
  const session = await auth.api.getSession({ headers: request.headers });
  const userId = session?.user?.id;
  if (!userId) {
    return json({ error: "Sign in to view your Ink Well." }, 401);
  }
  const state = await getInkStateForUser(userId);
  if (!state) return json({ error: "Account not found." }, 404);
  return json({ ink: state });
}

/** Deduct actual provider usage from the user's Ink balance (clamped at 0). */
export async function chargeInk(
  userId: string,
  usage: InkUsage,
  now: Date = new Date(),
): Promise<{ state: InkState; cost: number } | null> {
  const row = await inkRowFor(userId);
  if (!row) return null;
  const pricing = getInkTierPricing(row.plan, row.billingPeriod);
  const storedLast = row.inkLastUpdatedAt?.getTime() ?? 0;
  const capacity =
    row.inkMaxCapacity > 0 ? row.inkMaxCapacity : pricing.maxCapacity;
  const regen =
    row.inkRegenPerMin > 0 ? row.inkRegenPerMin : pricing.regenPerMinute;
  const current =
    storedLast > 0
      ? currentInkBalance(
          row.inkBalance,
          capacity,
          regen,
          storedLast,
          now.getTime(),
        )
      : pricing.maxCapacity;
  const available =
    storedLast > 0
      ? nextBalanceForChange(pricing, capacity, current)
      : pricing.maxCapacity;
  const cost = calculateInkCost(usage);
  const nextBalance = Math.max(0, available - cost);
  await db
    .update(user)
    .set({
      inkBalance: nextBalance,
      inkMaxCapacity: pricing.maxCapacity,
      inkRegenPerMin: pricing.regenPerMinute,
      inkLastUpdatedAt: now,
    })
    .where(eq(user.id, userId));
  return { state: stateFrom(pricing, nextBalance, now), cost };
}

/** Add one-time Ink Refill drops, allowing the balance to exceed capacity. */
export async function creditInkDrops(
  userId: string,
  drops: number,
  now: Date = new Date(),
): Promise<InkState | null> {
  if (!Number.isFinite(drops) || drops <= 0) return null;
  const state = await getInkStateForUser(userId, now);
  if (!state) return null;
  const nextBalance = Math.max(0, state.balance) + Math.floor(drops);
  await db
    .update(user)
    .set({
      inkBalance: nextBalance,
      inkMaxCapacity: state.capacity,
      inkRegenPerMin: state.regenPerMinute,
      inkLastUpdatedAt: now,
    })
    .where(eq(user.id, userId));
  return { ...state, balance: nextBalance, lastUpdatedAt: now.getTime() };
}

/** Charge using raw provider `usage` JSON (DeepSeek or OpenAI-compatible). */
export async function chargeInkFromRawUsage(
  userId: string,
  rawUsage: unknown,
  fallback: { promptTokens: number; completionTokens: number },
  now: Date = new Date(),
): Promise<{ state: InkState; cost: number } | null> {
  const normalized = normalizeInkUsage(rawUsage);
  const empty =
    normalized.prompt_cache_hit_tokens === 0 &&
    normalized.prompt_cache_miss_tokens === 0 &&
    normalized.completion_tokens === 0;
  const usage: InkUsage = empty
    ? {
        prompt_cache_hit_tokens: Math.max(0, Math.round(fallback.promptTokens)),
        prompt_cache_miss_tokens: 0,
        completion_tokens: Math.max(0, Math.round(fallback.completionTokens)),
      }
    : normalized;
  return chargeInk(userId, usage, now);
}

export type InkGateResult =
  | { ok: true; state: InkState }
  | { ok: false; response: Response };

/** Reject with 402 when the well cannot cover the minimum estimated cost. */
export async function requireInk(
  userId: string,
  requiredDrops: number,
  now: Date = new Date(),
): Promise<InkGateResult> {
  const state = await getInkStateForUser(userId, now);
  if (!state) {
    return { ok: false, response: json({ error: "Account not found." }, 404) };
  }
  if (state.balance >= requiredDrops) return { ok: true, state };
  const secondsUntilReady = secondsUntilInk(
    state.balance,
    state.capacity,
    state.regenPerMinute,
    state.lastUpdatedAt,
    requiredDrops,
    now.getTime(),
  );
  const waitMinutes =
    secondsUntilReady === null || secondsUntilReady === undefined
      ? null
      : Math.max(1, Math.ceil(secondsUntilReady / 60));
  return {
    ok: false,
    response: json(
      {
        error:
          waitMinutes === null
            ? "Insufficient Ink. Lower your context or upgrade your tier."
            : `Insufficient Ink. Your Ink Well will have enough in about ${waitMinutes} minute${waitMinutes === 1 ? "" : "s"}.`,
        code: "insufficient_ink",
        balance: state.balance,
        capacity: state.capacity,
        required: requiredDrops,
        regenPerMinute: state.regenPerMinute,
        secondsUntilReady,
      },
      402,
    ),
  };
}

const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX = 2;
const generationHits = new Map<string, number[]>();

/** Hard 2 generation requests / 60 seconds limit per user. */
export function consumeGenerationRateLimit(
  userId: string,
  nowMs: number = Date.now(),
):
  | { ok: true }
  | { ok: false; retryAfterSeconds: number } {
  const hits = (generationHits.get(userId) ?? []).filter(
    (timestamp) => nowMs - timestamp < RATE_LIMIT_WINDOW_MS,
  );
  if (hits.length >= RATE_LIMIT_MAX) {
    const oldest = hits[0] ?? nowMs;
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((RATE_LIMIT_WINDOW_MS - (nowMs - oldest)) / 1000),
    );
    generationHits.set(userId, hits);
    return { ok: false, retryAfterSeconds };
  }
  hits.push(nowMs);
  generationHits.set(userId, hits);
  return { ok: true };
}

export function rateLimitResponse(retryAfterSeconds: number): Response {
  return new Response(
    JSON.stringify({
      error:
        "Slow down — you can generate up to 2 replies per minute per account.",
      code: "rate_limited",
      retryAfterSeconds,
    }),
    {
      status: 429,
      headers: {
        "content-type": "application/json",
        "retry-after": String(retryAfterSeconds),
      },
    },
  );
}
