import { createSignal } from "solid-js";

import { fetchInk } from "./content";
import type { InkState } from "./ink";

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
