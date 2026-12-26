import { type JSX } from "@solidjs/web";
import { Show } from "solid-js";

import { LanguagesIcon, XIcon } from "~/components/icons";
import { SearchField } from "~/components/search-field";
import { SectionLabel } from "~/components/section-label";
import { SortSelect } from "~/components/sort-select";
import { TagField } from "~/components/tag-field";
import { LANGUAGES, type CatalogKind } from "~/lib/catalog";
import {
  SORT_OPTIONS,
  type CatalogFilters,
  type SortId,
} from "~/lib/catalog-filters";

export interface CatalogFilterPanelProps {
  filters: CatalogFilters;
  /** Prefix for the control ids so multiple panels can coexist. */
  idPrefix: string;
  placeholder: string;
  ariaLabel: string;
  /** What the page searches; controls that don't apply are hidden. */
  kind?: CatalogKind | "all" | "sessions";
  /** Extra controls rendered above the search field (e.g. a kind switcher). */
  children?: JSX.Element;
}

/**
 * The search/sort/tag/language controls shared by every browse route. Each
 * control writes straight to the URL through {@link CatalogFilters}.
 */
export function CatalogFilterPanel(props: CatalogFilterPanelProps) {
  const filters = props.filters;
  const submit = (event: SubmitEvent) => event.preventDefault();
  const kind = () => props.kind ?? "all";
  const showSort = () => kind() !== "tags";
  const showContentFilters = () =>
    kind() === "bots" || kind() === "lorebooks" || kind() === "all";
  const visibleFilterCount = () => {
    let count = filters.query() ? 1 : 0;
    if (showContentFilters()) {
      count +=
        filters.includedTags().length +
        filters.excludedTags().length +
        filters.languages().length;
    }
    return count;
  };

  return (
    <div class="space-y-3">
      <SectionLabel title="Search">
        <span class="text-muted-foreground text-sm">
          {visibleFilterCount()} filter
          {visibleFilterCount() === 1 ? "" : "s"}
        </span>
      </SectionLabel>

      <Show when={props.children}>{props.children}</Show>

      <div class="flex flex-col gap-2 sm:flex-row sm:items-center">
        <form onSubmit={submit} role="search" class="min-w-0 flex-1">
          <SearchField
            id={`${props.idPrefix}-search`}
            value={filters.searchText()}
            onValueChange={(value) =>
              filters.setParam({ search: value || undefined })
            }
            label="Search"
            placeholder={props.placeholder}
            ariaLabel={props.ariaLabel}
          />
        </form>

        <Show when={showSort()}>
          <div class="w-full sm:w-auto sm:shrink-0">
            <SortSelect
              options={SORT_OPTIONS}
              value={filters.sort()}
              onChange={(id) => filters.selectSort(id as SortId)}
              direction={filters.direction()}
              onDirectionChange={filters.setDirection}
            />
          </div>
        </Show>
      </div>

      <Show when={showContentFilters()}>
        <TagField
          id={`${props.idPrefix}-tags`}
          label="Tags"
          value={filters.includedTags()}
          onValueChange={(next) => filters.setListParam("tags", next)}
          creatable={false}
          placeholder="Filter by tags…"
        />

        <TagField
          id={`${props.idPrefix}-exclude-tags`}
          label="Exclude tags"
          icon={XIcon}
          value={filters.excludedTags()}
          onValueChange={(next) => filters.setListParam("exclude", next)}
          creatable={false}
          placeholder="Hide items with these tags…"
        />

        <TagField
          id={`${props.idPrefix}-languages`}
          label="Languages"
          icon={LanguagesIcon}
          value={filters.languages()}
          onValueChange={(next) => filters.setListParam("languages", next)}
          suggestions={LANGUAGES}
          creatable={false}
          preserveCase
          placeholder="Any language…"
        />
      </Show>
    </div>
  );
}
