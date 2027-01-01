import { fetchInk } from "./content";
import type { InkRefillPackId, InkState } from "./ink";
import {
  clearInkState,
  inkNow,
  inkState,
  inkWave,
  setInkState,
} from "./ink-state";

export { clearInkState, inkNow, inkState, inkWave };

/** Start a one-time Ink Refill checkout and redirect to Stripe. */
export async function startInkRefill(packId: InkRefillPackId): Promise<void> {
  const response = await fetch("/api/billing/ink-refill", {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ pack: packId }),
  });
  const data = (await response.json().catch(() => ({}))) as {
    url?: string;
    error?: string;
  };
  if (!response.ok) {
    throw new Error(data.error ?? "Could not start the Ink Refill checkout.");
  }
  if (!data.url) {
    throw new Error("Stripe did not return a checkout URL.");
  }
  window.location.href = data.url;
}

/** Fetch the lazy current Ink Well balance from the server. */
export async function refreshInk(): Promise<InkState | null> {
  try {
    const state = await fetchInk();
    setInkState(state);
    return state;
  } catch {
    return null;
  }
}

const POLL_INTERVAL_MS = 60_000;
let pollConsumers = 0;
let pollTimer: number | undefined;

/**
 * Poll the Ink Well while at least one meter is on screen. Returns a release
 * callback intended for `onCleanup`.
 */
export function retainInkPolling(): () => void {
  pollConsumers += 1;
  if (typeof window !== "undefined" && pollTimer === undefined) {
    pollTimer = window.setInterval(() => void refreshInk(), POLL_INTERVAL_MS);
  }
  return () => {
    pollConsumers -= 1;
    if (pollConsumers <= 0 && pollTimer !== undefined) {
      pollConsumers = 0;
      window.clearInterval(pollTimer);
      pollTimer = undefined;
    }
  };
}
