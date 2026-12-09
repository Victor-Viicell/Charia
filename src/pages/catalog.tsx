import { useSearchParams } from "@solidjs/router";
import { For, Show, createEffect, createMemo, createSignal } from "solid-js";

import { CatalogCard } from "~/components/catalog-card";
import {
  ChevronRightIcon,
  LanguagesIcon,
  SearchIcon,
  XIcon,
} from "~/components/icons";
import { SearchField } from "~/components/search-field";
import { SortSelect, type SortDirection } from "~/components/sort-select";
import { TagField } from "~/components/tag-field";
import { Button } from "~/components/ui/button";
import { Card, CardContent } from "~/components/ui/card";
import {
  CATALOG_META,
  LANGUAGES,
  getAllTags,
  searchCatalog,
  type CatalogItem,
  type CatalogKind,
} from "~/lib/catalog";

const PAGE_SIZE = 3;

const SORT_OPTIONS = [
  { id: "trending", label: "Trending" },
  { id: "latest", label: "Latest" },
  { id: "alphabetical", label: "A–Z" },
] as const;

type SortId = (typeof SORT_OPTIONS)[number]["id"];

/** Each order has a natural direction; the toggle flips it. */
const SORT_DIRECTION: Record<SortId, SortDirection> = {
  trending: "desc",
  latest: "desc",
  alphabetical: "asc",
};

function firstParam(value: string | string[] | undefined): string | undefined {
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
  return item.id === tag || item.tags.includes(tag);
}

export interface CatalogPageProps {
  kind: CatalogKind;
}

/** Searchable grid shared by every browse route. */
export function CatalogPage(props: CatalogPageProps) {
  const meta = () => CATALOG_META[props.kind];
  const [searchParams, setSearchParams] = useSearchParams();
  const [page, setPage] = createSignal(1);

  // The URL is the single source of truth: every control writes a param.
  const setParam = (patch: Record<string, string | undefined>) =>
    setSearchParams(patch, { replace: true });

  const setListParam = (key: string, values: string[]) =>
    setParam({ [key]: values.length ? values.join(",") : undefined });

  const searchText = () => firstParam(searchParams.search) ?? "";
  const query = () => searchText().trim();
  const includedTags = () => listParam(searchParams.tags);
  const excludedTags = () => listParam(searchParams.exclude);
  const languages = () => listParam(searchParams.languages);

  // One count per applied filter value, plus the search term itself.
  const filterCount = () =>
    (query() ? 1 : 0) + includedTags().length + excludedTags().length + languages().length;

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

  const results = createMemo(() => {
    let items = searchCatalog(props.kind, query());

    const include = includedTags();
    if (include.length > 0) {
      items = items.filter((item) => include.some((tag) => hasTag(item, tag)));
    }

    const exclude = excludedTags();
    if (exclude.length > 0) {
      items = items.filter((item) => !exclude.some((tag) => hasTag(item, tag)));
    }

    const langs = languages();
    if (langs.length > 0) {
      items = items.filter((item) =>
        item.languages.some((language) => langs.includes(language)),
      );
    }

    const sorted = [...items];
    switch (sort()) {
      case "trending":
        sorted.sort((a, b) => popularity(a) - popularity(b));
        break;
      case "alphabetical":
        sorted.sort((a, b) => a.title.localeCompare(b.title));
        break;
      // "latest" keeps catalog order, which is newest first once reversed.
      case "latest":
      default:
        break;
    }
    if (direction() === "desc") sorted.reverse();
    return sorted;
  });

  const pageCount = () => Math.max(1, Math.ceil(results().length / PAGE_SIZE));
  const pageItems = () =>
    results().slice((page() - 1) * PAGE_SIZE, page() * PAGE_SIZE);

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

  const submit = (event: SubmitEvent) => {
    event.preventDefault();
  };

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

  return (
    <div class="space-y-6">
      <div class="space-y-3">
        <div class="flex items-center justify-between gap-4">
          <h2 class="font-semibold tracking-tight">Search</h2>
          <span class="text-muted-foreground text-sm">
            {filterCount()} filter{filterCount() === 1 ? "" : "s"}
          </span>
        </div>

        <form onSubmit={submit} role="search">
          <SearchField
            id="catalog-search"
            value={searchText()}
            onValueChange={(value) =>
              setParam({ search: value || undefined })
            }
            label="Search"
            placeholder={`Search ${meta().title.toLowerCase()}…`}
            ariaLabel={`Search ${meta().title.toLowerCase()}`}
          />
        </form>

        <SortSelect
          options={SORT_OPTIONS}
          value={sort()}
          onChange={(id) => selectSort(id as SortId)}
          direction={direction()}
          onDirectionChange={setDirection}
        />

        <TagField
          id="catalog-tags"
          label="Tags"
          value={includedTags()}
          onValueChange={(next) => setListParam("tags", next)}
          suggestions={getAllTags()}
          creatable={false}
          placeholder="Filter by tags…"
        />

        <TagField
          id="catalog-exclude-tags"
          label="Exclude tags"
          icon={XIcon}
          value={excludedTags()}
          onValueChange={(next) => setListParam("exclude", next)}
          suggestions={getAllTags()}
          creatable={false}
          placeholder="Hide items with these tags…"
        />

        <TagField
          id="catalog-languages"
          label="Languages"
          icon={LanguagesIcon}
          value={languages()}
          onValueChange={(next) => setListParam("languages", next)}
          suggestions={LANGUAGES}
          creatable={false}
          preserveCase
          placeholder="Any language…"
        />
      </div>

      <div class="flex items-center justify-between gap-4">
        <h2 class="font-semibold tracking-tight">{meta().title}</h2>
        <span class="text-muted-foreground text-sm">
          {results().length} result{results().length === 1 ? "" : "s"}
          <Show when={query()}> for “{query()}”</Show>
        </span>
      </div>

      <Show
        when={results().length > 0}
        fallback={
          <Card>
            <CardContent class="flex flex-col items-center gap-3 py-12 text-center">
              <span class="bg-muted text-muted-foreground grid size-10 place-items-center rounded-full">
                <SearchIcon class="size-5" />
              </span>
              <div class="space-y-1">
                <p class="font-medium">
                  No {meta().singular.toLowerCase()}s found
                </p>
                <p class="text-muted-foreground text-sm">
                  Try a different search or clear the filters.
                </p>
              </div>
              <Button variant="outline" onClick={clearAll}>
                Clear filters
              </Button>
            </CardContent>
          </Card>
        }
      >
        <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <For each={pageItems()}>
            {(item) => <CatalogCard item={item} kind={props.kind} />}
          </For>
        </div>

        <Show when={pageCount() > 1}>
          <div class="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
            <p class="text-muted-foreground text-sm">
              Page <span class="text-foreground font-medium">{page()}</span> of{" "}
              {pageCount()}
            </p>
            <div class="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page() === 1}
                onClick={() => setPage((current) => Math.max(1, current - 1))}
              >
                <ChevronRightIcon class="size-4 rotate-180" />
                Previous
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={page() === pageCount()}
                onClick={() =>
                  setPage((current) => Math.min(pageCount(), current + 1))
                }
              >
                Next
                <ChevronRightIcon class="size-4" />
              </Button>
            </div>
          </div>
        </Show>
      </Show>
    </div>
  );
}

export const BotsPage = () => <CatalogPage kind="bots" />;
export const LorebooksPage = () => <CatalogPage kind="lorebooks" />;
export const UsersPage = () => <CatalogPage kind="users" />;
export const TagsPage = () => <CatalogPage kind="tags" />;
