import { createSignal } from "solid-js";

import { fetchTags, type TagSuggestion } from "./content";

/**
 * Shared cache for the database-backed tag list. Every {@link TagField} reads
 * from this signal instead of each fetching `/api/tags` on its own.
 */
const [tags, setTags] = createSignal<TagSuggestion[]>([]);
let loaded = false;
let inflight: Promise<TagSuggestion[]> | null = null;

/** The tag list loaded so far (empty until {@link loadTags} resolves). */
export function tagSuggestions(): TagSuggestion[] {
  return tags();
}

/**
 * Fetch the tag list once and share it across all fields. Pass `force` to
 * refresh after new content (and therefore new tags) is published.
 */
export function loadTags(force = false): Promise<TagSuggestion[]> {
  if (loaded && !force) return Promise.resolve(tags());
  if (inflight) return inflight;

  inflight = fetchTags()
    .then((list) => {
      loaded = true;
      setTags(list);
      return list;
    })
    .catch(() => tags())
    .finally(() => {
      inflight = null;
    });

  return inflight;
}
