import {
  INK_DROPS_PER_USD,
  INK_TIERS,
  INK_TIER_ORDER,
  SAWTOOTH_PRUNE_TARGET_TOKENS,
  calculateInkCost,
  normalizeBillingPeriod,
  secondsUntilInk,
  type BillingPeriod,
  type InkTierId,
} from "./ink";

function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export const INK_TEST_STORAGE_KEY = "charia-ink-test-v2";

export interface InkTestTierValues {
  capacity: number;
  weeklyCapacity: number;
  regenPerMinute: number;
  maxContext: number;
  maxTokens: number;
  priceUsd: number;
  weeklyPriceUsd: number;
  skipSummary: boolean;
}

/** Effective values for a billing period (weekly uses its scaled-down well). */
export function tierValuesForPeriod(
  tier: InkTestTierValues,
  period: BillingPeriod,
): InkTestTierValues {
  if (period !== "weekly") return tier;
  return {
    ...tier,
    capacity: tier.weeklyCapacity,
    priceUsd: tier.weeklyPriceUsd,
  };
}

export function billingPeriodDays(period: BillingPeriod): number {
  return period === "weekly" ? 7 : 30;
}

export type InkTestTiers = Record<InkTierId, InkTestTierValues>;

export interface InkTestScenario {
  inputTokensPerReply: number;
  outputTokensPerReply: number;
  cacheHitRatePct: number;
  extraUsagePct: number;
  /** Active hours per day the user spends in the app. */
  hoursPerDay: number;
  /** Wait between requests while active (30s minimum from the 2/min limit). */
  secondsBetweenRequests: number;
  /** When Ink is low, wait for the lazy well to refill instead of blocking. */
  autoWaitForInk: boolean;
  days: number;
  startingBalancePct: number;
}

export interface InkTestChatConfig {
  userTokens: number;
  responseTokens: number;
  staticPrefixTokens: number;
  summaryTokens: number;
}

export interface InkTestState {
  version: 1;
  selectedTier: InkTierId;
  billingPeriod: BillingPeriod;
  tiers: InkTestTiers;
  scenario: InkTestScenario;
  chat: InkTestChatConfig;
}

export interface ChatSimMessage {
  id: string;
  role: "user" | "assistant";
  tokens: number;
}

export interface ChatSimTurn {
  turn: number;
  userTokens: number;
  assistantTokens: number;
  promptTokens: number;
  cacheHitTokens: number;
  cacheMissTokens: number;
  cacheHitPct: number;
  prunedMessages: number;
  droppedTokens: number;
  summaryTokens: number;
  summaryCost: number;
  requestCost: number;
  totalCost: number;
  balanceBefore: number;
  balanceAfter: number;
  waitedSeconds: number;
  blocked: boolean;
  blockedUntilSeconds?: number | null;
  replyCapped?: boolean;
  overflowDrops: number;
  summarySkipped?: boolean;
}

export interface ChatSimState {
  messages: ChatSimMessage[];
  prunedCount: number;
  summaryTokens: number;
  lastPromptTokens: number;
  balance: number;
  turn: number;
  totalInkSpent: number;
  totalSummaryInk: number;
  simulatedMs: number;
  totalRegenerated: number;
  totalWaitedSeconds: number;
  totalOverflow: number;
  totalOverflowSeconds: number;
  turns: ChatSimTurn[];
}

export interface EffectiveReplyUsage {
  promptCacheHitTokens: number;
  promptCacheMissTokens: number;
  completionTokens: number;
  costDrops: number;
  costUsd: number;
  contextCapped: boolean;
  replyCapped: boolean;
}

export interface InkTestMetrics {
  usage: EffectiveReplyUsage;
  costPerReply: number;
  costPerReplyUsd: number;
  repliesPerDay: number;
  hoursPerDay: number;
  secondsBetweenRequests: number;
  monthlyReplies: number;
  monthlyDrops: number;
  unthrottledMonthlyDrops: number;
  reachableMonthlyDrops: number;
  monthlyApiCostUsd: number;
  monthlyRegenerated: number;
  monthlyRevenue: number;
  monthlyProfit: number;
  marginPct: number | null;
  sustainableRepliesPerDay: number | null;
  breakEvenRepliesPerMonth: number | null;
  simulatedDays: number;
  simulatedReplies: number;
  simulatedSpent: number;
  simulatedRegenerated: number;
  finalBalance: number;
  minBalance: number;
  waitedSeconds: number;
  forcedWaits: number;
  blockedReplies: number;
  firstBlockedAtDay: number | null;
  /** Regeneration that overflowed because the well was already full. */
  overflowDrops: number;
  overflowPerMonth: number;
  overflowSeconds: number;
  keptValueUsd: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_REPLIES_PER_DAY = 2 * 60 * 24;

export function defaultTierValues(): InkTestTiers {
  const result = {} as InkTestTiers;
  for (const id of INK_TIER_ORDER) {
    const tier = INK_TIERS[id];
    result[id] = {
      capacity: tier.maxCapacity,
      weeklyCapacity: tier.weeklyMaxCapacity,
      regenPerMinute: tier.regenPerMinute,
      maxContext: tier.maxContext,
      maxTokens: tier.maxTokens,
      priceUsd: tier.priceUsd,
      weeklyPriceUsd: tier.weeklyPriceUsd,
      skipSummary: tier.skipSummary,
    };
  }
  return result;
}

export function createDefaultInkTestState(): InkTestState {
  return {
    version: 1,
    selectedTier: "starter",
    billingPeriod: "monthly",
    tiers: defaultTierValues(),
    scenario: {
      inputTokensPerReply: 6000,
      outputTokensPerReply: 500,
      cacheHitRatePct: 90,
      extraUsagePct: 10,
      hoursPerDay: 1.5,
      secondsBetweenRequests: 60,
      autoWaitForInk: true,
      days: 30,
      startingBalancePct: 100,
    },
    chat: {
      userTokens: 120,
      responseTokens: 300,
      staticPrefixTokens: 1200,
      summaryTokens: 300,
    },
  };
}

function finiteNumber(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function sanitizeTier(
  raw: unknown,
  fallback: InkTestTierValues,
): InkTestTierValues {
  if (!raw || typeof raw !== "object") return { ...fallback };
  const record = raw as Record<string, unknown>;
  return {
    capacity: Math.max(0, finiteNumber(record.capacity, fallback.capacity)),
    weeklyCapacity: Math.max(
      0,
      finiteNumber(record.weeklyCapacity, fallback.weeklyCapacity),
    ),
    regenPerMinute: Math.max(
      0,
      finiteNumber(record.regenPerMinute, fallback.regenPerMinute),
    ),
    maxContext: Math.max(
      0,
      finiteNumber(record.maxContext, fallback.maxContext),
    ),
    maxTokens: Math.max(0, finiteNumber(record.maxTokens, fallback.maxTokens)),
    priceUsd: Math.max(0, finiteNumber(record.priceUsd, fallback.priceUsd)),
    weeklyPriceUsd: Math.max(
      0,
      finiteNumber(record.weeklyPriceUsd, fallback.weeklyPriceUsd),
    ),
    skipSummary:
      typeof record.skipSummary === "boolean"
        ? record.skipSummary
        : fallback.skipSummary,
  };
}

export function sanitizeInkTestState(raw: unknown): InkTestState {
  const defaults = createDefaultInkTestState();
  if (!raw || typeof raw !== "object") return defaults;
  const record = raw as Record<string, unknown>;
  const rawTiers =
    record.tiers && typeof record.tiers === "object"
      ? (record.tiers as Record<string, unknown>)
      : {};
  const tiers = {} as InkTestTiers;
  for (const id of INK_TIER_ORDER) {
    tiers[id] = sanitizeTier(rawTiers[id], defaults.tiers[id]);
  }
  const rawScenario =
    record.scenario && typeof record.scenario === "object"
      ? (record.scenario as Record<string, unknown>)
      : {};
  const rawChat =
    record.chat && typeof record.chat === "object"
      ? (record.chat as Record<string, unknown>)
      : {};
  const secondsBetweenRequests = clampNumber(
    finiteNumber(
      rawScenario.secondsBetweenRequests,
      finiteNumber(
        rawChat.secondsBetweenRequests,
        defaults.scenario.secondsBetweenRequests,
      ),
    ),
    30,
    3600,
  );
  const legacyReplies =
    typeof rawScenario.repliesPerDay === "number" &&
    Number.isFinite(rawScenario.repliesPerDay)
      ? rawScenario.repliesPerDay
      : null;
  const hoursPerDay = clampNumber(
    rawScenario.hoursPerDay === undefined && legacyReplies !== null
      ? (legacyReplies * secondsBetweenRequests) / 3600
      : finiteNumber(rawScenario.hoursPerDay, defaults.scenario.hoursPerDay),
    0,
    24,
  );
  const scenario: InkTestScenario = {
    inputTokensPerReply: Math.max(
      0,
      finiteNumber(
        rawScenario.inputTokensPerReply,
        defaults.scenario.inputTokensPerReply,
      ),
    ),
    outputTokensPerReply: Math.max(
      0,
      finiteNumber(
        rawScenario.outputTokensPerReply,
        defaults.scenario.outputTokensPerReply,
      ),
    ),
    cacheHitRatePct: clampNumber(
      finiteNumber(rawScenario.cacheHitRatePct, defaults.scenario.cacheHitRatePct),
      0,
      100,
    ),
    extraUsagePct: clampNumber(
      finiteNumber(rawScenario.extraUsagePct, defaults.scenario.extraUsagePct),
      0,
      1000,
    ),
    hoursPerDay,
    secondsBetweenRequests,
    autoWaitForInk:
      typeof rawScenario.autoWaitForInk === "boolean"
        ? rawScenario.autoWaitForInk
        : defaults.scenario.autoWaitForInk,
    days: Math.round(
      clampNumber(
        finiteNumber(rawScenario.days, defaults.scenario.days),
        1,
        365,
      ),
    ),
    startingBalancePct: clampNumber(
      finiteNumber(
        rawScenario.startingBalancePct,
        defaults.scenario.startingBalancePct,
      ),
      0,
      100,
    ),
  };
  const chat: InkTestChatConfig = {
    userTokens: Math.max(
      1,
      Math.round(finiteNumber(rawChat.userTokens, defaults.chat.userTokens)),
    ),
    responseTokens: Math.max(
      1,
      Math.round(
        finiteNumber(rawChat.responseTokens, defaults.chat.responseTokens),
      ),
    ),
    staticPrefixTokens: Math.max(
      0,
      Math.round(
        finiteNumber(
          rawChat.staticPrefixTokens,
          defaults.chat.staticPrefixTokens,
        ),
      ),
    ),
    summaryTokens: Math.max(
      0,
      Math.round(
        finiteNumber(rawChat.summaryTokens, defaults.chat.summaryTokens),
      ),
    ),
  };
  const selected = INK_TIER_ORDER.includes(record.selectedTier as InkTierId)
    ? (record.selectedTier as InkTierId)
    : defaults.selectedTier;
  return {
    version: 1,
    selectedTier: selected,
    billingPeriod: normalizeBillingPeriod(record.billingPeriod),
    tiers,
    scenario,
    chat,
  };
}

export function loadInkTestState(): InkTestState {
  try {
    const raw = window.localStorage.getItem(INK_TEST_STORAGE_KEY);
    if (!raw) return createDefaultInkTestState();
    return sanitizeInkTestState(JSON.parse(raw));
  } catch {
    return createDefaultInkTestState();
  }
}

export function saveInkTestState(state: InkTestState): void {
  try {
    window.localStorage.setItem(INK_TEST_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Persistence is best-effort.
  }
}

/** Billable usage for one reply under the scenario and tier limits. */
export function effectiveReplyUsage(
  scenario: InkTestScenario,
  tier: InkTestTierValues,
): EffectiveReplyUsage {
  const contextCapped =
    tier.maxContext > 0 &&
    scenario.inputTokensPerReply > tier.maxContext;
  const replyCapped =
    tier.maxTokens > 0 && scenario.outputTokensPerReply > tier.maxTokens;
  const inputTokens = contextCapped
    ? tier.maxContext
    : Math.max(0, scenario.inputTokensPerReply);
  const outputTokens = replyCapped
    ? tier.maxTokens
    : Math.max(0, scenario.outputTokensPerReply);
  const hitRate = clampNumber(scenario.cacheHitRatePct, 0, 100) / 100;
  const promptCacheHitTokens = inputTokens * hitRate;
  const promptCacheMissTokens = inputTokens - promptCacheHitTokens;
  const baseCost = calculateInkCost({
    prompt_cache_hit_tokens: promptCacheHitTokens,
    prompt_cache_miss_tokens: promptCacheMissTokens,
    completion_tokens: outputTokens,
  });
  const extra = clampNumber(scenario.extraUsagePct, 0, 1000) / 100;
  const costDrops = Number((baseCost * (1 + extra)).toFixed(4));
  return {
    promptCacheHitTokens,
    promptCacheMissTokens,
    completionTokens: outputTokens,
    costDrops,
    costUsd: costDrops / INK_DROPS_PER_USD,
    contextCapped,
    replyCapped,
  };
}

/** Minimum 30s spacing from the hard 2 requests / minute rate limit. */
export function effectiveSecondsBetweenRequests(
  scenario: InkTestScenario,
): number {
  return Math.max(30, Math.min(3600, scenario.secondsBetweenRequests));
}

/** Replies/day implied by active hours/day and wait time between requests. */
export function repliesPerDayForScenario(
  scenario: InkTestScenario,
): number {
  const hours = clampNumber(scenario.hoursPerDay, 0, 24);
  const spacing = effectiveSecondsBetweenRequests(scenario);
  return Math.round(
    clampNumber((hours * 3600) / spacing, 0, MAX_REPLIES_PER_DAY),
  );
}

/**
 * Simulate the lazy Ink Well across active days, including Ink waits.
 * `projectionDays` is the billing period used for revenue/supply totals
 * (30 for monthly, 7 for weekly).
 */
export function simulateInkTier(
  tier: InkTestTierValues,
  scenario: InkTestScenario,
  projectionDays = 30,
): InkTestMetrics {
  const usage = effectiveReplyUsage(scenario, tier);
  const costPerReply = usage.costDrops;
  const capacity = Math.max(0, tier.capacity);
  const regen = Math.max(0, tier.regenPerMinute);
  const days = Math.max(1, Math.round(scenario.days));
  const periodDays = clampNumber(projectionDays, 1, 365);
  const horizonMs = days * DAY_MS;
  const hoursPerDay = clampNumber(scenario.hoursPerDay, 0, 24);
  const spacingSeconds = effectiveSecondsBetweenRequests(scenario);
  const repliesPerDay = repliesPerDayForScenario(scenario);
  let balance =
    capacity * (clampNumber(scenario.startingBalancePct, 0, 100) / 100);
  let currentMs = 0;
  let totalSpent = 0;
  let totalRegenerated = 0;
  let waitedMs = 0;
  let forcedWaits = 0;
  let blockedReplies = 0;
  let completedReplies = 0;
  let firstBlockedAtDay: number | null = null;
  let minBalance = balance;
  let overflowDrops = 0;
  let overflowSeconds = 0;

  const addRegen = (elapsedMs: number) => {
    if (elapsedMs <= 0) return;
    const theoretical = (elapsedMs / 60_000) * regen;
    const room = Math.max(0, capacity - balance);
    const added = Math.min(room, theoretical);
    balance += added;
    totalRegenerated += added;
    const overflow = Math.max(0, theoretical - added);
    if (overflow > 0) {
      overflowDrops += overflow;
      if (regen > 0) overflowSeconds += (overflow / regen) * 60;
    }
  };

  if (repliesPerDay === 0) {
    addRegen(horizonMs);
    currentMs = horizonMs;
    minBalance = balance;
  } else {
    const intervalMs = spacingSeconds * 1000;
    let stopped = false;
    for (let day = 0; day < days && !stopped; day += 1) {
      const dayStartMs = day * DAY_MS;
      if (currentMs < dayStartMs) {
        addRegen(dayStartMs - currentMs);
        currentMs = dayStartMs;
      }
      for (let index = 0; index < repliesPerDay; index += 1) {
        if (index > 0) {
          if (currentMs + intervalMs > horizonMs) {
            stopped = true;
            break;
          }
          addRegen(intervalMs);
          currentMs += intervalMs;
        }
        if (currentMs > horizonMs) {
          stopped = true;
          break;
        }
        const atDay = currentMs / DAY_MS;
        if (costPerReply <= 0 || balance + 1e-9 >= costPerReply) {
          balance = Math.max(0, balance - costPerReply);
          totalSpent += costPerReply;
          completedReplies += 1;
        } else if (
          scenario.autoWaitForInk &&
          regen > 0 &&
          capacity + 1e-9 >= costPerReply
        ) {
          const missing = Math.max(0, costPerReply - balance);
          const waitMs = (missing / regen) * 60_000;
          if (currentMs + waitMs > horizonMs) {
            // The next reply cannot be funded before the simulation window ends.
            const remainingMs = Math.max(0, horizonMs - currentMs);
            addRegen(remainingMs);
            waitedMs += remainingMs;
            currentMs = horizonMs;
            stopped = true;
            break;
          }
          addRegen(waitMs);
          currentMs += waitMs;
          waitedMs += waitMs;
          forcedWaits += 1;
          balance = Math.max(0, balance - costPerReply);
          totalSpent += costPerReply;
          completedReplies += 1;
          if (firstBlockedAtDay === null) firstBlockedAtDay = atDay;
        } else {
          blockedReplies += 1;
          if (firstBlockedAtDay === null) firstBlockedAtDay = atDay;
        }
        if (balance < minBalance) minBalance = balance;
      }
    }
    if (currentMs < horizonMs) {
      // Account for lazy refill during the rest of the simulated window.
      addRegen(horizonMs - currentMs);
      currentMs = horizonMs;
      if (balance < minBalance) minBalance = balance;
    }
  }

  const monthlyReplies = repliesPerDay * periodDays;
  const unthrottledMonthlyDrops = costPerReply * monthlyReplies;
  const startingBalance =
    capacity * (clampNumber(scenario.startingBalancePct, 0, 100) / 100);
  const monthlyRegenerated = regen * 60 * 24 * periodDays;
  const reachableMonthlyDrops = startingBalance + monthlyRegenerated;
  // A tier cannot spend more than its starting balance + 30 days of regen,
  // even if the shared scenario assumes unthrottled usage.
  const monthlyDrops = Math.min(
    unthrottledMonthlyDrops,
    reachableMonthlyDrops,
  );
  const monthlyApiCostUsd = monthlyDrops / INK_DROPS_PER_USD;
  const price = Math.max(0, tier.priceUsd);
  const monthlyRevenue = price;
  const monthlyProfit = monthlyRevenue - monthlyApiCostUsd;
  const marginPct =
    price > 0 ? (monthlyProfit / monthlyRevenue) * 100 : null;
  const sustainableRepliesPerDay =
    costPerReply > 0
      ? Math.min(
          MAX_REPLIES_PER_DAY,
          Math.floor((regen * 60 * 24) / costPerReply),
        )
      : null;
  const breakEvenRepliesPerMonth =
    costPerReply > 0 ? (price * INK_DROPS_PER_USD) / costPerReply : null;

  return {
    usage,
    costPerReply,
    costPerReplyUsd: costPerReply / INK_DROPS_PER_USD,
    repliesPerDay,
    hoursPerDay,
    secondsBetweenRequests: spacingSeconds,
    monthlyReplies,
    monthlyDrops,
    unthrottledMonthlyDrops,
    reachableMonthlyDrops,
    monthlyApiCostUsd,
    monthlyRegenerated,
    monthlyRevenue,
    monthlyProfit,
    marginPct,
    sustainableRepliesPerDay,
    breakEvenRepliesPerMonth,
    simulatedDays: days,
    simulatedReplies: completedReplies,
    simulatedSpent: totalSpent,
    simulatedRegenerated: totalRegenerated,
    finalBalance: balance,
    minBalance,
    waitedSeconds: waitedMs / 1000,
    forcedWaits,
    blockedReplies,
    firstBlockedAtDay,
    overflowDrops,
    overflowPerMonth: overflowDrops * (periodDays / days),
    overflowSeconds,
    keptValueUsd:
      (overflowDrops * (periodDays / days)) / INK_DROPS_PER_USD,
  };
}

export function formatUsd(value: number, maximumFractionDigits = 2): string {
  const safe = Number.isFinite(value) ? value : 0;
  const max = Math.max(2, Math.min(6, Math.round(maximumFractionDigits)));
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: max,
  }).format(safe);
}

export function formatPreciseUsd(value: number): string {
  const abs = Math.abs(value);
  if (!Number.isFinite(value) || abs === 0) return formatUsd(0, 2);
  if (abs < 0.001) return formatUsd(value, 6);
  if (abs < 1) return formatUsd(value, 4);
  return formatUsd(value, 2);
}

export function formatDrops(value: number, maximumFractionDigits = 1): string {
  const safe = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat("en-US", {
    maximumFractionDigits,
  }).format(safe);
}

export function formatPct(value: number | null, maximumFractionDigits = 1): string {
  if (value === null || !Number.isFinite(value)) return "—";
  return `${new Intl.NumberFormat("en-US", {
    maximumFractionDigits,
  }).format(value)}%`;
}

export function formatInt(value: number): string {
  if (!Number.isFinite(value)) return "0";
  return Math.round(value).toLocaleString("en-US");
}

export function createChatSimState(
  tier: InkTestTierValues,
  startingBalancePct = 100,
): ChatSimState {
  const capacity = Math.max(0, tier.capacity);
  return {
    messages: [],
    prunedCount: 0,
    summaryTokens: 0,
    lastPromptTokens: 0,
    balance: capacity * (clampNumber(startingBalancePct, 0, 100) / 100),
    turn: 0,
    totalInkSpent: 0,
    totalSummaryInk: 0,
    simulatedMs: 0,
    totalRegenerated: 0,
    totalWaitedSeconds: 0,
    totalOverflow: 0,
    totalOverflowSeconds: 0,
    turns: [],
  };
}

function sumMessageTokens(
  messages: ChatSimMessage[],
  fromIndex: number,
): number {
  let total = 0;
  for (let index = fromIndex; index < messages.length; index += 1) {
    total += messages[index]?.tokens ?? 0;
  }
  return total;
}

/** One simulated request through the same sawtooth context + Ink rules. */
export function simulateChatRequest(
  state: ChatSimState,
  config: InkTestChatConfig,
  tier: InkTestTierValues,
  scenario: InkTestScenario,
): { state: ChatSimState; turn: ChatSimTurn } {
  const capacity = Math.max(0, tier.capacity);
  const regen = Math.max(0, tier.regenPerMinute);
  const spacingMs = effectiveSecondsBetweenRequests(scenario) * 1000;
  const elapsedMs = state.turn === 0 ? 0 : spacingMs;
  let balance = Math.min(capacity, Math.max(0, state.balance));
  let regenerated = 0;
  let overflow = 0;
  let overflowSeconds = 0;
  const addRegen = (ms: number) => {
    if (ms <= 0) return;
    const theoretical = (ms / 60_000) * regen;
    const room = Math.max(0, capacity - balance);
    const added = Math.min(room, theoretical);
    balance += added;
    regenerated += added;
    const over = Math.max(0, theoretical - added);
    if (over > 0) {
      overflow += over;
      if (regen > 0) overflowSeconds += (over / regen) * 60;
    }
  };
  addRegen(elapsedMs);

  const turnNumber = state.turn + 1;
  const userTokens = Math.max(1, Math.round(config.userTokens));
  const requestedAssistant = Math.max(1, Math.round(config.responseTokens));
  const assistantTokens =
    tier.maxTokens > 0
      ? Math.min(requestedAssistant, tier.maxTokens)
      : requestedAssistant;
  const replyCapped = assistantTokens < requestedAssistant;
  const staticPrefix = Math.max(0, Math.round(config.staticPrefixTokens));
  const summarySize = Math.max(0, Math.round(config.summaryTokens));

  const userMessage: ChatSimMessage = {
    id: `sim-${turnNumber}-user`,
    role: "user",
    tokens: userTokens,
  };
  const nextMessages = [...state.messages, userMessage];

  let candidatePrunedCount = state.prunedCount;
  let candidateSummaryTokens = state.summaryTokens;
  let candidateSummaryCost = 0;
  let candidatePrunedMessages = 0;
  let candidateDroppedTokens = 0;
  let summarySkipped = false;

  let candidatePromptTokens =
    staticPrefix +
    (candidatePrunedCount > 0 ? candidateSummaryTokens : 0) +
    sumMessageTokens(nextMessages, candidatePrunedCount);

  if (tier.maxContext > 0 && candidatePromptTokens > tier.maxContext) {
    const pruneTarget = Math.min(
      SAWTOOTH_PRUNE_TARGET_TOKENS,
      Math.max(1000, Math.floor(tier.maxContext * 0.75)),
    );
    const effectiveHistory = nextMessages.slice(candidatePrunedCount);
    const summaryAfterPrune = tier.skipSummary ? 0 : summarySize;
    let dropCount = 0;
    let remaining =
      staticPrefix +
      summaryAfterPrune +
      sumMessageTokens(effectiveHistory, 0);
    while (
      remaining > pruneTarget &&
      dropCount < effectiveHistory.length - 1
    ) {
      const dropped = effectiveHistory[dropCount]?.tokens ?? 0;
      remaining -= dropped;
      candidateDroppedTokens += dropped;
      dropCount += 1;
    }
    if (dropCount > 0) {
      candidatePrunedCount = state.prunedCount + dropCount;
      candidatePrunedMessages = dropCount;
      if (tier.skipSummary) {
        summarySkipped = true;
        candidateSummaryCost = 0;
        candidateSummaryTokens = 0;
        candidatePromptTokens =
          staticPrefix +
          sumMessageTokens(nextMessages, candidatePrunedCount);
      } else {
        const previousSummary = candidateSummaryTokens;
        const summaryPromptTokens =
          Math.min(4000, candidateDroppedTokens) + previousSummary + 200;
        candidateSummaryCost = calculateInkCost({
          prompt_cache_hit_tokens: 0,
          prompt_cache_miss_tokens: summaryPromptTokens,
          completion_tokens: summarySize,
        });
        candidateSummaryTokens = summarySize;
        candidatePromptTokens =
          staticPrefix +
          candidateSummaryTokens +
          sumMessageTokens(nextMessages, candidatePrunedCount);
      }
    }
  }

  const requiredMinimum = calculateInkCost({
    prompt_cache_hit_tokens: 0,
    prompt_cache_miss_tokens: candidatePromptTokens,
    completion_tokens: tier.maxTokens > 0 ? tier.maxTokens : assistantTokens,
  });

  let waitedMs = 0;
  if (balance + 1e-9 < requiredMinimum) {
    const canWait =
      scenario.autoWaitForInk && regen > 0 && capacity + 1e-9 >= requiredMinimum;
    if (canWait) {
      const missing = Math.max(0, requiredMinimum - balance);
      waitedMs = (missing / regen) * 60_000;
      addRegen(waitedMs);
    } else {
      const blockedSeconds = secondsUntilInk(
        balance,
        capacity,
        regen,
        0,
        requiredMinimum,
        0,
      );
      const turn: ChatSimTurn = {
        turn: turnNumber,
        userTokens,
        assistantTokens: 0,
        promptTokens: candidatePromptTokens,
        cacheHitTokens: 0,
        cacheMissTokens: candidatePromptTokens,
        cacheHitPct: 0,
        prunedMessages: 0,
        droppedTokens: 0,
        summaryTokens: 0,
        summaryCost: 0,
        requestCost: 0,
        totalCost: 0,
        balanceBefore: balance,
        balanceAfter: balance,
        waitedSeconds: 0,
        blocked: true,
        blockedUntilSeconds: blockedSeconds,
        replyCapped,
        overflowDrops: overflow,
      };
      return {
        state: {
          ...state,
          balance,
          turn: turnNumber,
          simulatedMs: state.simulatedMs + elapsedMs,
          totalRegenerated: state.totalRegenerated + regenerated,
          totalOverflow: state.totalOverflow + overflow,
          totalOverflowSeconds: state.totalOverflowSeconds + overflowSeconds,
          turns: [...state.turns, turn],
        },
        turn,
      };
    }
  }

  const balanceBefore = balance;
  const waitedSeconds = waitedMs / 1000;
  let balanceAfter = balance;
  if (candidateSummaryCost > 0) {
    balanceAfter = Math.max(0, balanceAfter - candidateSummaryCost);
  }

  let cacheHitTokens = 0;
  if (state.lastPromptTokens > 0) {
    cacheHitTokens =
      candidatePrunedMessages > 0
        ? Math.min(staticPrefix, candidatePromptTokens)
        : Math.min(state.lastPromptTokens, candidatePromptTokens);
  }
  const cacheMissTokens = Math.max(
    0,
    candidatePromptTokens - cacheHitTokens,
  );
  const requestCost = calculateInkCost({
    prompt_cache_hit_tokens: cacheHitTokens,
    prompt_cache_miss_tokens: cacheMissTokens,
    completion_tokens: assistantTokens,
  });
  balanceAfter = Math.max(0, balanceAfter - requestCost);
  const totalCost = candidateSummaryCost + requestCost;
  const cacheHitPct =
    candidatePromptTokens > 0
      ? (cacheHitTokens / candidatePromptTokens) * 100
      : 0;

  const assistantMessage: ChatSimMessage = {
    id: `sim-${turnNumber}-assistant`,
    role: "assistant",
    tokens: assistantTokens,
  };
  const turn: ChatSimTurn = {
    turn: turnNumber,
    userTokens,
    assistantTokens,
    promptTokens: candidatePromptTokens,
    cacheHitTokens,
    cacheMissTokens,
    cacheHitPct,
    prunedMessages: candidatePrunedMessages,
    droppedTokens: candidateDroppedTokens,
    summaryTokens: candidateSummaryTokens,
    summaryCost: candidateSummaryCost,
    requestCost,
    totalCost,
    balanceBefore,
    balanceAfter,
    waitedSeconds,
    blocked: false,
    replyCapped,
    overflowDrops: overflow,
    summarySkipped,
  };
  const nextState: ChatSimState = {
    messages: [...nextMessages, assistantMessage],
    prunedCount: candidatePrunedCount,
    summaryTokens: candidateSummaryTokens,
    lastPromptTokens: candidatePromptTokens,
    balance: balanceAfter,
    turn: turnNumber,
    totalInkSpent: state.totalInkSpent + totalCost,
    totalSummaryInk: state.totalSummaryInk + candidateSummaryCost,
    simulatedMs: state.simulatedMs + elapsedMs + waitedMs,
    totalRegenerated: state.totalRegenerated + regenerated,
    totalWaitedSeconds: state.totalWaitedSeconds + waitedSeconds,
    totalOverflow: state.totalOverflow + overflow,
    totalOverflowSeconds: state.totalOverflowSeconds + overflowSeconds,
    turns: [...state.turns, turn],
  };
  return { state: nextState, turn };
}

export function runChatSimRequests(
  state: ChatSimState,
  count: number,
  config: InkTestChatConfig,
  tier: InkTestTierValues,
  scenario: InkTestScenario,
): ChatSimState {
  let current = state;
  const runs = Math.max(1, Math.min(100, Math.round(count)));
  for (let index = 0; index < runs; index += 1) {
    current = simulateChatRequest(current, config, tier, scenario).state;
  }
  return current;
}
