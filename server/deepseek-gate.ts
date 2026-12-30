import type { InkTierId } from "../src/lib/ink.js";

/**
 * In-process concurrency gate for DeepSeek's shared account pool.
 *
 * Below the free limit every tier passes through immediately. Between the free
 * limit and the account ceiling, only paid tiers may take the reserved slots;
 * Free requests wait here instead of hitting DeepSeek's HTTP 429 wall. When
 * the whole pool is busy, queued paid requests are served Ultra → Pro → Starter.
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
/** At or above this many active streams (80% of the pool), Free users queue. */
export const DEEPSEEK_FREE_LIMIT = Math.min(
  DEEPSEEK_CONCURRENCY_LIMIT,
  parsePositiveInt(
    process.env.DEEPSEEK_FREE_LIMIT,
    Math.floor(DEEPSEEK_CONCURRENCY_LIMIT * 0.8),
  ),
);
export const DEEPSEEK_PAID_RESERVE =
  DEEPSEEK_CONCURRENCY_LIMIT - DEEPSEEK_FREE_LIMIT;

const TIER_PRIORITY: Record<InkTierId, number> = {
  free: 0,
  starter: 1,
  pro: 2,
  ultra: 3,
};

interface Waiter {
  priority: number;
  resolve: (release: () => void) => void;
  reject: (error: Error) => void;
  signal?: AbortSignal;
  onAbort?: () => void;
}

let activeStreams = 0;
const waiters: Waiter[] = [];

function canAcquire(priority: number): boolean {
  if (activeStreams >= DEEPSEEK_CONCURRENCY_LIMIT) return false;
  if (priority <= 0) return activeStreams < DEEPSEEK_FREE_LIMIT;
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
    let nextIndex = -1;
    for (let index = 0; index < waiters.length; index += 1) {
      const waiter = waiters[index];
      if (!waiter || !canAcquire(waiter.priority)) continue;
      if (
        nextIndex < 0 ||
        waiter.priority > (waiters[nextIndex]?.priority ?? -1)
      ) {
        nextIndex = index;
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
  const priority = TIER_PRIORITY[tier] ?? 0;
  if (waiters.length === 0 && canAcquire(priority)) {
    activeStreams += 1;
    return makeRelease();
  }
  return new Promise<() => void>((resolve, reject) => {
    const waiter: Waiter = {
      priority,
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
  };
}
