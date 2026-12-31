import { createSignal } from "solid-js";

import { fetchInk } from "./content";
import type { InkRefillPackId, InkState } from "./ink";

const [inkState, setInkState] = createSignal<InkState | null>(null);
const [inkNow, setInkNow] = createSignal(Date.now());

if (typeof window !== "undefined") {
  window.setInterval(() => setInkNow(Date.now()), 15_000);
}

export { inkNow, inkState };

/** Replace the cached Ink state (e.g. from an SSE `done` payload). */
export function applyInkState(next: unknown): void {
  if (!next || typeof next !== "object") return;
  const record = next as Partial<InkState>;
  if (
    typeof record.tier === "string" &&
    typeof record.balance === "number" &&
    typeof record.capacity === "number" &&
    typeof record.regenPerMinute === "number"
  ) {
    setInkState(record as InkState);
  }
}

export function clearInkState(): void {
  setInkState(null);
}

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
