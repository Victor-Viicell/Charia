import { For, Show } from "solid-js";

import { CatalogCard } from "~/components/catalog-card";
import { SearchIcon } from "~/components/icons";
import { Pagination } from "~/components/pagination";
import { SectionLabel } from "~/components/section-label";
import { Button } from "~/components/ui/button";
import { Card, CardContent } from "~/components/ui/card";
import type { CatalogItem, CatalogKind } from "~/lib/catalog";

export interface CatalogResultEntry {
  item: CatalogItem;
  kind: CatalogKind;
}

export interface CatalogResultsProps {
  /** Heading shown above the grid, e.g. "Bots" or "Results". */
  title: string;
  /** The current page of results. */
  entries: CatalogResultEntry[];
  /** Total matches across every page. */
  total: number;
  /** Active search term, appended to the result count. */
  query?: string;
  page: number;
  pageCount: number;
  onPageChange: (page: number) => void;
  onClear: () => void;
  emptyTitle: string;
  emptyDescription?: string;
}

/** Result heading, card grid, empty state, and pagination. */
export function CatalogResults(props: CatalogResultsProps) {
  return (
    <div class="space-y-4">
      <SectionLabel title={props.title}>
        <span class="text-muted-foreground text-sm">
          {props.total} result{props.total === 1 ? "" : "s"}
          <Show when={props.query}> for “{props.query}”</Show>
        </span>
      </SectionLabel>

      <Show
        when={props.total > 0}
        fallback={
          <Card>
            <CardContent class="flex flex-col items-center gap-3 py-12 text-center">
              <span class="bg-muted text-muted-foreground grid size-10 place-items-center rounded-full">
                <SearchIcon class="size-5" />
              </span>
              <div class="space-y-1">
                <p class="font-medium">{props.emptyTitle}</p>
                <p class="text-muted-foreground text-sm">
                  {props.emptyDescription ??
                    "Try a different search or clear the filters."}
                </p>
              </div>
              <Button variant="outline" onClick={props.onClear}>
                Clear filters
              </Button>
            </CardContent>
          </Card>
        }
      >
        <Pagination
          page={props.page}
          pageCount={props.pageCount}
          onPageChange={props.onPageChange}
        />

        <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          <For each={props.entries}>
            {(entry) => <CatalogCard item={entry.item} kind={entry.kind} />}
          </For>
        </div>

        <Pagination
          page={props.page}
          pageCount={props.pageCount}
          onPageChange={props.onPageChange}
        />
      </Show>
    </div>
  );
}
