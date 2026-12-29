import { createSignal } from "solid-js";

import { fetchUnreadNotifications } from "./content";

const [unreadCount, setUnreadCount] = createSignal(0);

export { unreadCount };

/** Update the badge from a known server count. */
export function syncUnreadCount(count: number): void {
  setUnreadCount(Math.max(0, count));
}

/** Optimistically adjust the count after a read action. */
export function adjustUnreadCount(delta: number): void {
  setUnreadCount((count) => Math.max(0, count + delta));
}

/** Refresh the unread notification count from the API (best-effort). */
export async function refreshUnreadCount(): Promise<void> {
  try {
    syncUnreadCount(await fetchUnreadNotifications());
  } catch {
    // The badge is best-effort; a failed count must not break navigation.
  }
}
