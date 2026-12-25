import { Errored, Loading, createMemo } from "solid-js";

import { CatalogFilterPanel } from "~/components/catalog-filter-panel";
import {
  CatalogResults,
  type CatalogResultEntry,
} from "~/components/catalog-results";
import { Button } from "~/components/ui/button";
import {
  matcher,
  CATALOG_META,
  type CatalogItem,
  type CatalogKind,
} from "~/lib/catalog";
import { PAGE_SIZE, useCatalogFilters } from "~/lib/catalog-filters";
import { loadCatalogItems } from "~/lib/catalog-source";

export interface CatalogPageProps {
  kind: CatalogKind;
}

/**
 * Searchable grid shared by every browse route.
 *
 * The rows come from the API (`loadCatalogItems`), not from a fixture list: a catalog
 * shows what is published. Search, tags, languages, order and paging run over the
 * fetched set, so a filter can only narrow content that exists — and an empty grid
 * means nothing is published, which is a different sentence from "nothing matched".
 */
export function CatalogPage(props: CatalogPageProps) {
  const meta = () => CATALOG_META[props.kind];
  const filters = useCatalogFilters();

  const items = createMemo(() => loadCatalogItems(props.kind));

  return (
    <div class="space-y-6">
      <CatalogFilterPanel
        filters={filters}
        kind={props.kind}
        idPrefix="catalog"
        placeholder={`Search ${meta().title.toLowerCase()}…`}
        ariaLabel={`Search ${meta().title.toLowerCase()}`}
      />

      <Errored
        fallback={(_error, reset) => (
          <div class="flex flex-col items-start gap-2">
            <p class="text-destructive text-sm">
              Couldn't load {meta().title.toLowerCase()}.
            </p>
            <Button variant="outline" size="sm" onClick={() => reset()}>
              Try again
            </Button>
          </div>
        )}
      >
        <Loading fallback={<p class="text-muted-foreground text-sm">Loading…</p>}>
          <CatalogGrid
            kind={props.kind}
            items={items() as unknown as CatalogItem[]}
            filters={filters}
          />
        </Loading>
      </Errored>
    </div>
  );
}

interface CatalogGridProps {
  kind: CatalogKind;
  /** Resolved rows — `<Loading>` above guarantees the promise has settled. */
  items: CatalogItem[];
  filters: ReturnType<typeof useCatalogFilters>;
}

function CatalogGrid(props: CatalogGridProps) {
  const meta = () => CATALOG_META[props.kind];

  const results = createMemo(() =>
    props.filters.applyFilters(
      props.items.filter(matcher(props.filters.query())),
      (item) => item,
    ),
  );

  const entries = createMemo((): CatalogResultEntry[] =>
    results()
      .slice(
        (props.filters.page() - 1) * PAGE_SIZE,
        props.filters.page() * PAGE_SIZE,
      )
      .map((item) => ({ item, kind: props.kind })),
  );

  const filtered = () =>
    Boolean(props.filters.query()) || props.filters.filterCount() > 0;

  return (
    <CatalogResults
      title={meta().title}
      entries={entries()}
      total={results().length}
      query={props.filters.query()}
      page={props.filters.page()}
      pageCount={Math.max(1, Math.ceil(results().length / PAGE_SIZE))}
      onPageChange={props.filters.setPage}
      onClear={props.filters.clearAll}
      emptyTitle={
        filtered()
          ? `No ${meta().singular.toLowerCase()}s found`
          : "Nothing published yet"
      }
      emptyDescription={
        filtered() ? undefined : "Check back once someone publishes one."
      }
    />
  );
}

export const BotsPage = () => <CatalogPage kind="bots" />;
export const LorebooksPage = () => <CatalogPage kind="lorebooks" />;
export const UsersPage = () => <CatalogPage kind="users" />;
export const TagsPage = () => <CatalogPage kind="tags" />;
