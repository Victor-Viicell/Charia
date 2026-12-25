import { createMemo } from "solid-js";

import { CatalogFilterPanel } from "~/components/catalog-filter-panel";
import {
  CatalogResults,
  type CatalogResultEntry,
} from "~/components/catalog-results";
import { KindSwitcher, type KindFilter } from "~/components/kind-switcher";
import {
  CATALOG_META,
  searchCatalog,
  type CatalogKind,
} from "~/lib/catalog";
import {
  PAGE_SIZE,
  firstParam,
  useCatalogFilters,
} from "~/lib/catalog-filters";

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

  const results = createMemo((): CatalogResultEntry[] =>
    filters.applyFilters(
      scopedKinds().flatMap((catalogKind) =>
        searchCatalog(catalogKind, filters.query()).map(
          (item): CatalogResultEntry => ({ item, kind: catalogKind }),
        ),
      ),
      (result) => result.item,
    ),
  );

  const entries = createMemo(() =>
    results().slice((filters.page() - 1) * PAGE_SIZE, filters.page() * PAGE_SIZE),
  );

  const pageCount = () => Math.max(1, Math.ceil(results().length / PAGE_SIZE));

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

      <CatalogResults
        title={title()}
        entries={entries()}
        total={results().length}
        query={filters.query()}
        page={filters.page()}
        pageCount={pageCount()}
        onPageChange={filters.setPage}
        onClear={filters.clearAll}
        emptyTitle={
          filters.query()
            ? `Nothing matched “${filters.query()}”`
            : "Nothing to show yet"
        }
      />
    </div>
  );
}
