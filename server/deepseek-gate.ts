import type { InkTierId } from "../src/lib/ink.js";

/**
 * In-process concurrency gate for DeepSeek's shared account pool.
 *
 * During peak hours (UTC windows from `DEEPSEEK_PEAK_HOURS`, default
 * `12:00-02:00`, or `"off"` to disable), Free requests queue once active
 * streams reach the free limit, paid tiers may take the reserved slots, and
 * queued paid requests are served Ultra → Pro → Starter. Outside peak hours
 * every tier shares the whole pool equally.
 *
 * PostgreSQL/Redis would be needed if Charia runs multiple server processes;
 * this deliberately stays small and dependency-free for the current single
 * Bun server.
 */

const parsePositiveInt = (value: string | undefined, fallback: number) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
};

export const DEEPSEEK_CONCURRENCY_LIMIT = parsePositiveInt(
  process.env.DEEPSEEK_CONCURRENCY_LIMIT,
  2_500,
);
/** At or above this many active streams during peak (80%), Free users queue. */
export const DEEPSEEK_FREE_LIMIT = Math.min(
  DEEPSEEK_CONCURRENCY_LIMIT,
  parsePositiveInt(
    process.env.DEEPSEEK_FREE_LIMIT,
    Math.floor(DEEPSEEK_CONCURRENCY_LIMIT * 0.8),
  ),
);
export const DEEPSEEK_PAID_RESERVE =
  DEEPSEEK_CONCURRENCY_LIMIT - DEEPSEEK_FREE_LIMIT;

/** Default peak window in UTC; override with `DEEPSEEK_PEAK_HOURS`. */
const DEFAULT_PEAK_HOURS = "12:00-02:00";

interface PeakWindow {
  /** Minutes since UTC midnight. */
  start: number;
  /** Minutes since UTC midnight; 1440 is the end of the day. */
  end: number;
}

function parseClockMinute(raw: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(raw.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (minutes > 59 || hours > 24 || (hours === 24 && minutes > 0)) return null;
  return hours * 60 + minutes;
}

function parsePeakWindows(raw: string | undefined): PeakWindow[] {
  const trimmed = raw?.trim() ?? "";
  if (/^(none|off)$/i.test(trimmed)) return [];
  const source = trimmed || DEFAULT_PEAK_HOURS;
  const windows: PeakWindow[] = [];
  for (const range of source.split(",")) {
    const [startRaw, endRaw] = range.split("-");
    if (!startRaw || !endRaw) continue;
    const start = parseClockMinute(startRaw);
    const end = parseClockMinute(endRaw);
    if (start === null || end === null) continue;
    windows.push({ start, end });
  }
  return windows;
}

export const DEEPSEEK_PEAK_WINDOWS = parsePeakWindows(
  process.env.DEEPSEEK_PEAK_HOURS,
);

/** True while the current UTC time falls inside a configured peak window. */
export function isPeakHour(now: Date = new Date()): boolean {
  if (DEEPSEEK_PEAK_WINDOWS.length === 0) return false;
  const minute = now.getUTCHours() * 60 + now.getUTCMinutes();
  return DEEPSEEK_PEAK_WINDOWS.some(({ start, end }) => {
    if (start === end) return true;
    if (start < end) return minute >= start && minute < end;
    return minute >= start || minute < end;
  });
}

const TIER_PRIORITY: Record<InkTierId, number> = {
  free: 0,
  starter: 1,
  pro: 2,
  ultra: 3,
};

function effectivePriority(tier: InkTierId, now: Date): number {
  return isPeakHour(now) ? (TIER_PRIORITY[tier] ?? 0) : 0;
}

interface Waiter {
  tier: InkTierId;
  resolve: (release: () => void) => void;
  reject: (error: Error) => void;
  signal?: AbortSignal;
  onAbort?: () => void;
}

let activeStreams = 0;
const waiters: Waiter[] = [];

function canAcquire(priority: number, now: Date): boolean {
  if (activeStreams >= DEEPSEEK_CONCURRENCY_LIMIT) return false;
  if (priority <= 0) {
    const freeLimit = isPeakHour(now)
      ? DEEPSEEK_FREE_LIMIT
      : DEEPSEEK_CONCURRENCY_LIMIT;
    return activeStreams < freeLimit;
  }
  return true;
}

function makeRelease(): () => void {
  let released = false;
  return () => {
    if (released) return;
    released = true;
    activeStreams = Math.max(0, activeStreams - 1);
    drain();
  };
}

function cleanupWaiter(waiter: Waiter): void {
  if (waiter.signal && waiter.onAbort) {
    waiter.signal.removeEventListener("abort", waiter.onAbort);
  }
  waiter.onAbort = undefined;
}

function drain(): void {
  for (;;) {
    const now = new Date();
    let nextIndex = -1;
    let nextPriority = -1;
    for (let index = 0; index < waiters.length; index += 1) {
      const waiter = waiters[index];
      if (!waiter) continue;
      const priority = effectivePriority(waiter.tier, now);
      if (!canAcquire(priority, now)) continue;
      if (nextIndex < 0 || priority > nextPriority) {
        nextIndex = index;
        nextPriority = priority;
      }
    }
    if (nextIndex < 0) return;
    const waiter = waiters.splice(nextIndex, 1)[0];
    if (!waiter) return;
    cleanupWaiter(waiter);
    activeStreams += 1;
    waiter.resolve(makeRelease());
  }
}

/** Acquire a DeepSeek concurrency slot for the user's tier. */
export async function acquireDeepSeekSlot(
  tier: InkTierId,
  signal?: AbortSignal,
): Promise<() => void> {
  if (signal?.aborted) {
    throw new DOMException("Aborted", "AbortError");
  }
  const now = new Date();
  if (waiters.length === 0 && canAcquire(effectivePriority(tier, now), now)) {
    activeStreams += 1;
    return makeRelease();
  }
  return new Promise<() => void>((resolve, reject) => {
    const waiter: Waiter = {
      tier,
      resolve,
      reject,
      signal,
    };
    if (signal) {
      waiter.onAbort = () => {
        const index = waiters.indexOf(waiter);
        if (index >= 0) waiters.splice(index, 1);
        cleanupWaiter(waiter);
        reject(new DOMException("Aborted", "AbortError"));
      };
      signal.addEventListener("abort", waiter.onAbort, { once: true });
    }
    waiters.push(waiter);
    drain();
  });
}

/** Stable anonymized DeepSeek `user_id` (ASCII letters, digits, `_`, `-`). */
export function deepseekUserId(userId: string): string {
  const safe = userId.replace(/[^a-zA-Z0-9_-]/g, "");
  const compact = safe.replace(/-/g, "").slice(0, 16);
  return `usr_${compact || "anonymous"}`;
}

/** Test/debug snapshot of the gate's current queue state. */
export function deepseekGateStats() {
  return {
    active: activeStreams,
    queued: waiters.length,
    limit: DEEPSEEK_CONCURRENCY_LIMIT,
    freeLimit: DEEPSEEK_FREE_LIMIT,
    paidReserve: DEEPSEEK_PAID_RESERVE,
    peak: isPeakHour(),
    peakWindows: DEEPSEEK_PEAK_WINDOWS.length,
  };
}
