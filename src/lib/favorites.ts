import { createSignal } from "solid-js";

import {
  fetchFavoriteIds,
  updateEngagement,
  type EngagementTargetType,
} from "~/lib/content";

function favoriteKey(type: EngagementTargetType, id: string): string {
  return `${type}:${id}`;
}

const [loaded, setLoaded] = createSignal(false);
const [keys, setKeys] = createSignal<ReadonlySet<string>>(new Set());
let pending: Promise<void> | null = null;

/** Load the viewer's favorites once; later calls reuse the cached set. */
export function ensureFavoritesLoaded(): Promise<void> {
  if (loaded()) return Promise.resolve();
  if (!pending) {
    pending = fetchFavoriteIds()
      .then((favorites) => {
        setKeys(
          new Set(
            favorites.map((entry) =>
              favoriteKey(entry.targetType, entry.targetId),
            ),
          ),
        );
        setLoaded(true);
      })
      .catch(() => {
        // Signed-out visitors have no favorites; retry on the next load.
      })
      .finally(() => {
        pending = null;
      });
  }
  return pending;
}

export function isFavorited(
  type: EngagementTargetType,
  id: string,
): boolean {
  return keys().has(favoriteKey(type, id));
}

/** Persist a favorite toggle and update the cached set. */
export async function setFavorite(
  type: EngagementTargetType,
  id: string,
  favorite: boolean,
): Promise<boolean> {
  const summary = await updateEngagement({
    targetType: type,
    targetId: id,
    favorite,
  });
  setKeys((current) => {
    const next = new Set(current);
    const key = favoriteKey(type, id);
    if (summary.myFavorite) next.add(key);
    else next.delete(key);
    return next;
  });
  return summary.myFavorite;
}
