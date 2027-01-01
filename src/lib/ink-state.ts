import { createSignal } from "solid-js";

import { currentInkBalance, type InkState } from "./ink";

export type InkWaveKind = "refill" | "spend";

export interface InkWave {
  kind: InkWaveKind;
  /** Monotonic id so repeated waves of the same kind still retrigger. */
  id: number;
  /** Wall-clock time of the change. */
  at: number;
  /** Meter fill width before the change, for animating on mount. */
  fromPercent: number;
  /** Meter fill width after the change. */
  toPercent: number;
}

type InkBaseline = Pick<
  InkState,
  "balance" | "capacity" | "regenPerMinute" | "lastUpdatedAt"
>;

const SNAPSHOT_KEY = "charia:ink-snapshot";

const [inkState, setInkStateSignal] = createSignal<InkState | null>(null);
const [inkNow, setInkNow] = createSignal(Date.now());
const [inkWave, setInkWave] = createSignal<InkWave | null>(null);

let previous: InkState | null = null;
let waveSeq = 0;

if (typeof window !== "undefined") {
  window.setInterval(() => setInkNow(Date.now()), 5_000);
}

export { inkNow, inkState, inkWave };

function percentFor(balance: number, capacity: number): number {
  if (capacity <= 0) return 0;
  return Math.min(100, Math.max(0, (balance / capacity) * 100));
}

/** Last observed state persisted across reloads (e.g. the Stripe redirect). */
function readBaseline(): InkBaseline | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(SNAPSHOT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<InkBaseline>;
    if (
      typeof parsed.balance === "number" &&
      typeof parsed.capacity === "number" &&
      typeof parsed.regenPerMinute === "number" &&
      typeof parsed.lastUpdatedAt === "number"
    ) {
      return parsed as InkBaseline;
    }
  } catch {
    // Storage unavailable or corrupt; fall back to no baseline.
  }
  return null;
}

function writeBaseline(state: InkBaseline): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      SNAPSHOT_KEY,
      JSON.stringify({
        balance: state.balance,
        capacity: state.capacity,
        regenPerMinute: state.regenPerMinute,
        lastUpdatedAt: state.lastUpdatedAt,
      }),
    );
  } catch {
    // Storage unavailable; polling still works without cross-reload waves.
  }
}

/**
 * Replace the cached Ink state. Compares the new balance against nothing more
 * than passive regen from the previous state so meaningful gains (refills) and
 * charges (spends) become a shared wave any mounted meter can animate.
 */
export function setInkState(next: InkState | null): void {
  if (next) {
    const baseline = previous ?? readBaseline();
    if (baseline) {
      const expected = currentInkBalance(
        baseline.balance,
        baseline.capacity,
        baseline.regenPerMinute,
        baseline.lastUpdatedAt,
        next.lastUpdatedAt,
      );
      const delta = next.balance - expected;
      // Net growth since the last snapshot (passive regen included) drives the
      // fill ripple; it does not need to line up with a whole-drop tick.
      const net = next.balance - baseline.balance;
      const kind: InkWaveKind | null =
        delta < -0.01
          ? "spend"
          : delta > 0.5 || net > 0.1
            ? "refill"
            : null;
      if (kind) {
        setInkWave({
          kind,
          id: ++waveSeq,
          at: Date.now(),
          fromPercent: percentFor(expected, baseline.capacity),
          toPercent: percentFor(next.balance, next.capacity),
        });
      }
    }
    writeBaseline(next);
  }
  previous = next;
  setInkStateSignal(next);
}

/** Replace the cached Ink state (e.g. from an SSE `done` payload). */
export function applyInkState(next: unknown): void {
  if (!next || typeof next !== "object") return;
  const record = next as Partial<InkState>;
  if (
    typeof record.tier === "string" &&
    typeof record.balance === "number" &&
    typeof record.capacity === "number" &&
    typeof record.regenPerMinute === "number" &&
    typeof record.lastUpdatedAt === "number"
  ) {
    setInkState(record as InkState);
  }
}

export function clearInkState(): void {
  previous = null;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(SNAPSHOT_KEY);
    } catch {
      // Ignore storage failures on sign-out.
    }
  }
  setInkStateSignal(null);
}
