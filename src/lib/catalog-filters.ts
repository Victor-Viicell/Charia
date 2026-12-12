import { useSearchParams } from "@solidjs/router";
import { createEffect, createSignal } from "solid-js";

import type { SortDirection } from "~/components/sort-select";
import type { CatalogItem } from "~/lib/catalog";
import { tagKey } from "~/lib/tag-format";

export const PAGE_SIZE = 3;

export const SORT_OPTIONS = [
  { id: "trending", label: "Trending" },
  { id: "latest", label: "Latest" },
  { id: "alphabetical", label: "A–Z" },
] as const;

export type SortId = (typeof SORT_OPTIONS)[number]["id"];

/** Each order has a natural direction; the toggle flips it. */
const SORT_DIRECTION: Record<SortId, SortDirection> = {
  trending: "desc",
  latest: "desc",
  alphabetical: "asc",
};

export function firstParam(
  value: string | string[] | undefined,
): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** Comma-separated list param, e.g. `?tags=cozy,fantasy`. */
function listParam(value: string | string[] | undefined): string[] {
  const raw = Array.isArray(value) ? value.join(",") : value;
  if (!raw) return [];
  return raw
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
}

/** Strip the unit so "18.2k chats" sorts as 18.2. */
function popularity(item: CatalogItem): number {
  const match = item.meta.match(/[\d.]+/);
  return match ? Number.parseFloat(match[0]) : 0;
}

/** Tag pages carry their tag as the item id, other kinds list it in `tags`. */
function hasTag(item: CatalogItem, tag: string): boolean {
  const key = tagKey(tag);
  return (
    tagKey(item.id) === key || item.tags.some((entry) => tagKey(entry) === key)
  );
}

/** The shape returned by {@link useCatalogFilters}. */
export type CatalogFilters = ReturnType<typeof useCatalogFilters>;

/**
 * URL-backed search, filter, and sort state shared by every browse route.
 * The URL is the single source of truth: every control writes a param, so the
 * exact configuration can be shared as a link.
 */
export function useCatalogFilters() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [page, setPage] = createSignal(1);

  const setParam = (patch: Record<string, string | undefined>) =>
    setSearchParams(patch, { replace: true });

  const setListParam = (key: string, values: string[]) =>
    setParam({ [key]: values.length ? values.join(",") : undefined });

  const searchText = () => firstParam(searchParams.search) ?? "";
  const query = () => searchText().trim();
  const includedTags = () => listParam(searchParams.tags);
  const excludedTags = () => listParam(searchParams.exclude);
  const languages = () => listParam(searchParams.languages);

  const sort = (): SortId => {
    const raw = firstParam(searchParams.sort);
    return SORT_OPTIONS.some((option) => option.id === raw)
      ? (raw as SortId)
      : "trending";
  };

  const direction = (): SortDirection => {
    const raw = firstParam(searchParams.dir);
    if (raw === "asc" || raw === "desc") return raw;
    return SORT_DIRECTION[sort()];
  };

  // Switching order drops the explicit direction so its natural one applies.
  const selectSort = (id: SortId) =>
    setParam({
      sort: id === "trending" ? undefined : id,
      dir: undefined,
    });

  const setDirection = (next: SortDirection) =>
    setParam({ dir: next === SORT_DIRECTION[sort()] ? undefined : next });

  // One count per applied filter value, plus the search term itself.
  const filterCount = () =>
    (query() ? 1 : 0) +
    includedTags().length +
    excludedTags().length +
    languages().length;

  /**
   * Apply the tag/language filters and the active order to a list. `getItem`
   * lets callers keep wrapper objects (e.g. item + kind) intact through the
   * sort so no separate lookup is needed while rendering.
   */
  const applyFilters = <T,>(
    items: T[],
    getItem: (value: T) => CatalogItem,
  ): T[] => {
    let list = items;

    const include = includedTags();
    if (include.length > 0) {
      list = list.filter((value) =>
        include.some((tag) => hasTag(getItem(value), tag)),
      );
    }

    const exclude = excludedTags();
    if (exclude.length > 0) {
      list = list.filter(
        (value) => !exclude.some((tag) => hasTag(getItem(value), tag)),
      );
    }

    const langs = languages();
    if (langs.length > 0) {
      list = list.filter((value) =>
        getItem(value).languages.some((language) => langs.includes(language)),
      );
    }

    const sorted = [...list];
    switch (sort()) {
      case "trending":
        sorted.sort((a, b) => popularity(getItem(a)) - popularity(getItem(b)));
        break;
      case "alphabetical":
        sorted.sort((a, b) =>
          getItem(a).title.localeCompare(getItem(b).title),
        );
        break;
      // "latest" keeps catalog order, which is newest first once reversed.
      case "latest":
      default:
        break;
    }
    if (direction() === "desc") sorted.reverse();
    return sorted;
  };

  // Changing the query, filters, or order starts over from the first page.
  createEffect(
    () =>
      [
        searchParams.search,
        searchParams.tags,
        searchParams.exclude,
        searchParams.languages,
        searchParams.sort,
        searchParams.dir,
      ] as const,
    () => {
      setPage(1);
    },
  );

  const clearAll = () =>
    setSearchParams(
      {
        search: undefined,
        tags: undefined,
        exclude: undefined,
        languages: undefined,
      },
      { replace: true },
    );

  return {
    searchParams,
    searchText,
    query,
    includedTags,
    excludedTags,
    languages,
    sort,
    direction,
    selectSort,
    setDirection,
    setParam,
    setListParam,
    filterCount,
    applyFilters,
    page,
    setPage,
    clearAll,
  };
}
