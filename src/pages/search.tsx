import { Errored, Loading, createMemo } from "solid-js";

import { CatalogFilterPanel } from "~/components/catalog-filter-panel";
import {
  CatalogResults,
  type CatalogResultEntry,
} from "~/components/catalog-results";
import { KindSwitcher, type KindFilter } from "~/components/kind-switcher";
import { Button } from "~/components/ui/button";
import {
  CATALOG_META,
  matcher,
  type CatalogKind,
} from "~/lib/catalog";
import {
  PAGE_SIZE,
  firstParam,
  useCatalogFilters,
} from "~/lib/catalog-filters";
import { loadCatalogItems } from "~/lib/catalog-source";

const KNOWN_KINDS: CatalogKind[] = ["bots", "lorebooks", "users", "tags"];

/** Site-wide search across every catalog type, mirroring the browse pages. */
export function SearchPage() {
  const filters = useCatalogFilters();

  const kind = (): KindFilter => {
    const raw = firstParam(filters.searchParams.kind);
    return raw && KNOWN_KINDS.includes(raw as CatalogKind)
      ? (raw as CatalogKind)
      : "all";
  };

  const setKind = (next: KindFilter) => {
    filters.setPage(1);
    const patch: Record<string, string | undefined> = {
      kind: next === "all" ? undefined : next,
    };
    if (next === "users" || next === "tags") {
      patch.tags = undefined;
      patch.exclude = undefined;
      patch.languages = undefined;
    }
    filters.setParam(patch);
  };

  const scopedKinds = (): CatalogKind[] =>
    kind() === "all" ? ["bots", "lorebooks"] : [kind() as CatalogKind];

  const loaded = createMemo(async () => {
    const groups = await Promise.all(
      scopedKinds().map(async (catalogKind) => ({
        kind: catalogKind,
        items: await loadCatalogItems(catalogKind),
      })),
    );
    return groups.flatMap(({ kind: catalogKind, items }) =>
      items
        .filter(matcher(filters.query()))
        .map((item): CatalogResultEntry => ({ item, kind: catalogKind })),
    );
  });

  const title = () =>
    kind() === "all" ? "Results" : CATALOG_META[kind() as CatalogKind].title;

  const scopedLabel = () =>
    kind() === "all" ? "bots and lorebooks" : title().toLowerCase();

  return (
    <div class="space-y-6">
      <CatalogFilterPanel
        filters={filters}
        kind={kind()}
        idPrefix="page"
        placeholder={`Search ${scopedLabel()}…`}
        ariaLabel="Search everything"
      >
        <KindSwitcher value={kind()} onChange={setKind} />
      </CatalogFilterPanel>

      <Errored
        fallback={(_error, reset) => (
          <div class="flex flex-col items-start gap-2">
            <p class="text-destructive text-sm">
              Couldn't load search results.
            </p>
            <Button variant="outline" size="sm" onClick={() => reset()}>
              Try again
            </Button>
          </div>
        )}
      >
        <Loading
          fallback={<p class="text-muted-foreground text-sm">Searching…</p>}
        >
          <SearchResults
            loaded={loaded() as unknown as CatalogResultEntry[]}
            filters={filters}
            title={title()}
          />
        </Loading>
      </Errored>
    </div>
  );
}

function SearchResults(props: {
  loaded: CatalogResultEntry[];
  filters: ReturnType<typeof useCatalogFilters>;
  title: string;
}) {
  const results = createMemo(() =>
    props.filters.applyFilters(props.loaded, (entry) => entry.item),
  );

  const entries = createMemo(() =>
    results().slice(
      (props.filters.page() - 1) * PAGE_SIZE,
      props.filters.page() * PAGE_SIZE,
    ),
  );

  const pageCount = () => Math.max(1, Math.ceil(results().length / PAGE_SIZE));

  return (
    <CatalogResults
      title={props.title}
      entries={entries()}
      total={results().length}
      query={props.filters.query()}
      page={props.filters.page()}
      pageCount={pageCount()}
      onPageChange={props.filters.setPage}
      onClear={props.filters.clearAll}
      emptyTitle={
        props.filters.query()
          ? `Nothing matched “${props.filters.query()}”`
          : "Nothing to show yet"
      }
    />
  );
}
