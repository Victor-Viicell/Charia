import { createMemo } from "solid-js";

import { CatalogFilterPanel } from "~/components/catalog-filter-panel";
import {
  CatalogResults,
  type CatalogResultEntry,
} from "~/components/catalog-results";
import { CATALOG_META, searchCatalog, type CatalogKind } from "~/lib/catalog";
import { PAGE_SIZE, useCatalogFilters } from "~/lib/catalog-filters";

export interface CatalogPageProps {
  kind: CatalogKind;
}

/** Searchable grid shared by every browse route. */
export function CatalogPage(props: CatalogPageProps) {
  const meta = () => CATALOG_META[props.kind];
  const filters = useCatalogFilters();

  const results = createMemo(() =>
    filters.applyFilters(
      searchCatalog(props.kind, filters.query()),
      (item) => item,
    ),
  );

  const entries = createMemo((): CatalogResultEntry[] =>
    results()
      .slice((filters.page() - 1) * PAGE_SIZE, filters.page() * PAGE_SIZE)
      .map((item) => ({ item, kind: props.kind })),
  );

  const pageCount = () => Math.max(1, Math.ceil(results().length / PAGE_SIZE));
  const title = () => meta().title.toLowerCase();

  return (
    <div class="space-y-6">
      <CatalogFilterPanel
        filters={filters}
        idPrefix="catalog"
        placeholder={`Search ${title()}…`}
        ariaLabel={`Search ${title()}`}
      />

      <CatalogResults
        title={meta().title}
        entries={entries()}
        total={results().length}
        query={filters.query()}
        page={filters.page()}
        pageCount={pageCount()}
        onPageChange={filters.setPage}
        onClear={filters.clearAll}
        emptyTitle={`No ${meta().singular.toLowerCase()}s found`}
      />
    </div>
  );
}

export const BotsPage = () => <CatalogPage kind="bots" />;
export const LorebooksPage = () => <CatalogPage kind="lorebooks" />;
export const UsersPage = () => <CatalogPage kind="users" />;
export const TagsPage = () => <CatalogPage kind="tags" />;
