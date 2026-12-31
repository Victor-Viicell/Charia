/**
 * Ink Well economy and tier definitions shared by the server and the client.
 *
 * 10,000 Ink Drops = $1.00 USD, so 1 Drop = $0.0001.
 * DeepSeek Flash usage is converted to Drops from the provider's exact usage
 * object (cached input, uncached input, and output tokens).
 */

export const INK_DROPS_PER_USD = 10_000;

/** Ink Drops per 1,000,000 tokens. */
export const RATE_CACHE_HIT_INPUT_1M = 50;
export const RATE_CACHE_MISS_INPUT_1M = 2100;
export const RATE_OUTPUT_1M = 9000;

/** Context defaults from the economy spec. */
export const SAWTOOTH_PRUNE_TARGET_TOKENS = 10_000;

export type InkTierId = "free" | "starter" | "pro" | "ultra";

export type BillingPeriod = "monthly" | "weekly";

export interface InkTierConfig {
  id: InkTierId;
  name: string;
  /** Monthly price in USD. */
  priceUsd: number;
  /** Weekly price in USD (paid tiers only; free is always 0). */
  weeklyPriceUsd: number;
  /** Maximum Ink Drops stored in the well on a monthly plan. */
  maxCapacity: number;
  /** Maximum Ink Drops stored in the well on a weekly plan. */
  weeklyMaxCapacity: number;
  /** Ink Drops regenerated per minute (same for monthly and weekly). */
  regenPerMinute: number;
  /** Maximum prompt tokens for a request. */
  maxContext: number;
  /** Maximum output tokens per assistant reply. */
  maxTokens: number;
  /** Maximum pinned messages per session; null means unlimited. */
  maxPinnedMessages: number | null;
  /** Maximum saved user personas; null means unlimited. */
  maxPersonas: number | null;
  /** Maximum chat forks/branches per chat; null means unlimited. */
  maxBranchesPerChat: number | null;
  /** Maximum assistant variations per reply; null means unlimited. */
  maxSwipesPerReply: number | null;
  /** On prune, drop old turns instead of paying for an AI summary. */
  skipSummary: boolean;
  description: string;
  features: string[];
  /** Player-facing bullets when billed weekly (scaled well copy). */
  weeklyFeatures: string[];
}

export const INK_TIERS: Record<InkTierId, InkTierConfig> = {
  free: {
    id: "free",
    name: "Free",
    priceUsd: 0,
    weeklyPriceUsd: 0,
    maxCapacity: 600,
    weeklyMaxCapacity: 600,
    regenPerMinute: 0.15,
    maxContext: 8000,
    maxTokens: 250,
    maxPinnedMessages: 10,
    maxPersonas: 2,
    maxBranchesPerChat: 2,
    maxSwipesPerReply: 5,
    skipSummary: true,
    description: "Start any story and get a feel for Charia.",
    features: [
      "Full lorebooks & creator tools",
      "Standard story memory with concise replies",
      "2 personas · 2 branches · 5 swipes per reply",
      "10 pinned memories",
      "Daily Ink Well that refills automatically",
    ],
    weeklyFeatures: [
      "Full lorebooks & creator tools",
      "Standard story memory with concise replies",
      "2 personas · 2 branches · 5 swipes per reply",
      "10 pinned memories",
      "Daily Ink Well that refills automatically",
    ],
  },
  starter: {
    id: "starter",
    name: "Starter",
    priceUsd: 7,
    weeklyPriceUsd: 2.5,
    maxCapacity: 6000,
    weeklyMaxCapacity: 2000,
    regenPerMinute: 1.5,
    maxContext: 16_000,
    maxTokens: 350,
    maxPinnedMessages: 25,
    maxPersonas: 5,
    maxBranchesPerChat: 10,
    maxSwipesPerReply: 15,
    skipSummary: false,
    description: "For regulars who want longer, more coherent chats.",
    features: [
      "2x deeper story memory",
      "Expressive, multi-paragraph replies",
      "Smart AI summaries & 25 pinned memories",
      "5 personas · 10 branches · 15 swipes per reply",
      "Expanded Ink Well with faster refill & priority access",
    ],
    weeklyFeatures: [
      "2x deeper story memory",
      "Expressive, multi-paragraph replies",
      "Smart AI summaries & 25 pinned memories",
      "5 personas · 10 branches · 15 swipes per reply",
      "Weekly Ink Well with fast refill & priority access",
    ],
  },
  pro: {
    id: "pro",
    name: "Pro",
    priceUsd: 13,
    weeklyPriceUsd: 4.5,
    maxCapacity: 12_000,
    weeklyMaxCapacity: 4000,
    regenPerMinute: 2.8,
    maxContext: 32_000,
    maxTokens: 450,
    maxPinnedMessages: 50,
    maxPersonas: 15,
    maxBranchesPerChat: null,
    maxSwipesPerReply: 30,
    skipSummary: false,
    description: "For daily writers and long-running stories.",
    features: [
      "4x story memory for multi-chapter arcs",
      "Rich replies with continuous AI memory",
      "50 pinned memories for key story beats",
      "15 personas · unlimited branches · 30 swipes per reply",
      "Generous Ink Well with faster refill & priority access",
    ],
    weeklyFeatures: [
      "4x story memory for multi-chapter arcs",
      "Rich replies with continuous AI memory",
      "50 pinned memories for key story beats",
      "15 personas · unlimited branches · 30 swipes per reply",
      "Weekly Ink Well with faster refill & priority access",
    ],
  },
  ultra: {
    id: "ultra",
    name: "Ultra",
    priceUsd: 20,
    weeklyPriceUsd: 6.5,
    maxCapacity: 20_000,
    weeklyMaxCapacity: 7000,
    regenPerMinute: 4.3,
    maxContext: 60_000,
    maxTokens: 500,
    maxPinnedMessages: null,
    maxPersonas: null,
    maxBranchesPerChat: null,
    maxSwipesPerReply: null,
    skipSummary: false,
    description: "For marathon sessions, huge worlds, and demanding stories.",
    features: [
      "Maximum story memory for massive worlds",
      "Unrestrained, novel-style replies",
      "Unlimited pinned memories, personas, branches & swipes",
      "Deep continuous AI recall across epic histories",
      "Largest Ink Well with rapid regen & top-priority access",
    ],
    weeklyFeatures: [
      "Maximum story memory for massive worlds",
      "Unrestrained, novel-style replies",
      "Unlimited pinned memories, personas, branches & swipes",
      "Deep continuous AI recall across epic histories",
      "Weekly marathon Ink Well with top-priority access",
    ],
  },
};

export const INK_TIER_ORDER: InkTierId[] = [
  "free",
  "starter",
  "pro",
  "ultra",
];

export type InkRefillPackId = "vial" | "master";

export interface InkRefillPack {
  id: InkRefillPackId;
  name: string;
  drops: number;
  priceUsd: number;
  lookupKey: string;
  description: string;
}

/** Optional one-time Ink top-ups. Never required for normal usage. */
export const INK_REFILL_PACKS: Record<InkRefillPackId, InkRefillPack> = {
  vial: {
    id: "vial",
    name: "Ink Vial",
    drops: 10_000,
    priceUsd: 3.5,
    lookupKey: "charia_ink_vial",
    description: "10,000 drops — roughly 1,300–1,900 extra replies.",
  },
  master: {
    id: "master",
    name: "Master Inkwell",
    drops: 30_000,
    priceUsd: 9,
    lookupKey: "charia_ink_master",
    description: "30,000 drops — roughly 4,000–5,800 extra replies.",
  },
};

export const INK_REFILL_PACK_ORDER: InkRefillPackId[] = ["vial", "master"];

export function getInkRefillPack(value: unknown): InkRefillPack | null {
  if (typeof value !== "string") return null;
  const key = value.trim().toLowerCase();
  if (key === "vial" || key === "master") return INK_REFILL_PACKS[key];
  return null;
}

/** Map legacy/unknown plan values to a current tier. */
export function normalizeInkTier(value: unknown): InkTierId {
  if (typeof value !== "string") return "free";
  const normalized = value.trim().toLowerCase();
  if (normalized === "plus") return "starter";
  if (
    normalized === "free" ||
    normalized === "starter" ||
    normalized === "pro" ||
    normalized === "ultra"
  ) {
    return normalized;
  }
  return "free";
}

export function getInkTierConfig(tier: unknown): InkTierConfig {
  return INK_TIERS[normalizeInkTier(tier)];
}

/** Map legacy/unknown billing period values to a current period. */
export function normalizeBillingPeriod(value: unknown): BillingPeriod {
  if (typeof value !== "string") return "monthly";
  return value.trim().toLowerCase() === "weekly" ? "weekly" : "monthly";
}

/** Recover the tier a stored well capacity belongs to, if it matches a plan. */
export function inferInkTierFromCapacity(capacity: number): InkTierId | null {
  if (!Number.isFinite(capacity) || capacity <= 0) return null;
  for (const id of INK_TIER_ORDER) {
    const tier = INK_TIERS[id];
    if (tier.maxCapacity === capacity || tier.weeklyMaxCapacity === capacity) {
      return id;
    }
  }
  return null;
}

export interface InkTierPricing {
  tier: InkTierConfig;
  billingPeriod: BillingPeriod;
  priceUsd: number;
  maxCapacity: number;
  regenPerMinute: number;
  maxContext: number;
  maxTokens: number;
}

/**
 * Effective tier values for a billing period. Weekly plans keep the same
 * refill rate and limits but start with a scaled-down well so a one-week
 * subscriber cannot drain a full monthly buffer.
 */
export function getInkTierPricing(
  tier: unknown,
  billingPeriod?: unknown,
): InkTierPricing {
  const config = getInkTierConfig(tier);
  const period: BillingPeriod =
    config.id === "free" ? "monthly" : normalizeBillingPeriod(billingPeriod);
  return {
    tier: config,
    billingPeriod: period,
    priceUsd: period === "weekly" ? config.weeklyPriceUsd : config.priceUsd,
    maxCapacity:
      period === "weekly" ? config.weeklyMaxCapacity : config.maxCapacity,
    regenPerMinute: config.regenPerMinute,
    maxContext: config.maxContext,
    maxTokens: config.maxTokens,
  };
}

export interface InkUsage {
  prompt_cache_hit_tokens: number;
  prompt_cache_miss_tokens: number;
  completion_tokens: number;
}

function tokenNumber(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? value
    : 0;
}

/**
 * Normalize DeepSeek usage (`prompt_cache_hit_tokens`,
 * `prompt_cache_miss_tokens`, `completion_tokens`) and OpenAI-style fallbacks
 * into the canonical usage shape.
 */
export function normalizeInkUsage(raw: unknown): InkUsage {
  if (!raw || typeof raw !== "object") {
    return {
      prompt_cache_hit_tokens: 0,
      prompt_cache_miss_tokens: 0,
      completion_tokens: 0,
    };
  }
  const record = raw as Record<string, unknown>;
  const completion = tokenNumber(
    record.completion_tokens ?? record.output_tokens,
  );
  const explicitHit = tokenNumber(record.prompt_cache_hit_tokens);
  const explicitMiss = tokenNumber(record.prompt_cache_miss_tokens);
  if (explicitHit > 0 || explicitMiss > 0) {
    return {
      prompt_cache_hit_tokens: explicitHit,
      prompt_cache_miss_tokens: explicitMiss,
      completion_tokens: completion,
    };
  }
  const promptTotal = tokenNumber(
    record.prompt_tokens ?? record.input_tokens,
  );
  const details = record.prompt_tokens_details ?? record.input_tokens_details;
  const cached =
    details && typeof details === "object"
      ? tokenNumber((details as Record<string, unknown>).cached_tokens)
      : 0;
  const hit = Math.min(promptTotal, cached);
  return {
    prompt_cache_hit_tokens: hit,
    prompt_cache_miss_tokens: Math.max(0, promptTotal - hit),
    completion_tokens: completion,
  };
}

/** Exact Ink Drops charged for a provider response. */
export function calculateInkCost(usage: InkUsage): number {
  const hitCost =
    (Math.max(0, usage.prompt_cache_hit_tokens) / 1_000_000) *
    RATE_CACHE_HIT_INPUT_1M;
  const missCost =
    (Math.max(0, usage.prompt_cache_miss_tokens) / 1_000_000) *
    RATE_CACHE_MISS_INPUT_1M;
  const outCost =
    (Math.max(0, usage.completion_tokens) / 1_000_000) * RATE_OUTPUT_1M;
  return Number((hitCost + missCost + outCost).toFixed(4));
}

/**
 * Lazy Ink balance: balance + elapsed regeneration, capped at capacity.
 *
 * Balances above capacity come from one-time Ink Refill top-ups. While the
 * balance is above capacity, passive regeneration pauses so paid drops are
 * never overwritten; once spending brings it back below capacity, regen
 * resumes normally.
 */
export function currentInkBalance(
  balance: number,
  capacity: number,
  regenPerMinute: number,
  lastUpdatedAtMs: number,
  nowMs: number,
): number {
  const base = Math.max(0, balance);
  if (base >= capacity) return base;
  const elapsedMinutes = Math.max(0, (nowMs - lastUpdatedAtMs) / 60_000);
  const regenerated = elapsedMinutes * Math.max(0, regenPerMinute);
  return Math.min(capacity, base + regenerated);
}

/** Seconds until the well can cover `required` Drops, or null if unreachable. */
export function secondsUntilInk(
  balance: number,
  capacity: number,
  regenPerMinute: number,
  lastUpdatedAtMs: number,
  required: number,
  nowMs: number,
): number | null {
  if (required <= 0) return 0;
  const current = currentInkBalance(
    balance,
    capacity,
    regenPerMinute,
    lastUpdatedAtMs,
    nowMs,
  );
  if (current >= required) return 0;
  if (capacity < required) return null;
  if (regenPerMinute <= 0) return null;
  const missing = required - current;
  return Math.ceil((missing / regenPerMinute) * 60);
}

/** Shape returned by `GET /api/ink`. */
export interface InkState {
  tier: InkTierId;
  tierName: string;
  billingPeriod: BillingPeriod;
  balance: number;
  capacity: number;
  regenPerMinute: number;
  lastUpdatedAt: number;
  maxContext: number;
  maxTokens: number;
  priceUsd: number;
}

export function formatInkDrops(value: number): string {
  const safe = Number.isFinite(value) ? Math.max(0, value) : 0;
  return Math.floor(safe).toLocaleString("en-US");
}

export function formatInkRate(value: number): string {
  const safe = Number.isFinite(value) ? Math.max(0, value) : 0;
  return `${safe.toFixed(2)}/min`;
}
