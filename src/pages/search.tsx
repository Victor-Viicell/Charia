import { useSearchParams } from "@solidjs/router";
import { For, Show, createMemo } from "solid-js";

import { CatalogCard } from "~/components/catalog-card";
import { SearchIcon } from "~/components/icons";
import { PageHeader } from "~/components/page-header";
import { SearchField } from "~/components/search-field";
import { Card, CardContent } from "~/components/ui/card";
import {
  CATALOG_KINDS,
  CATALOG_META,
  searchCatalog,
} from "~/lib/catalog";

function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** Site-wide search across every catalog type. */
export function SearchPage() {
  const [searchParams, setSearchParams] = useSearchParams();

  const searchText = () => firstParam(searchParams.search) ?? "";
  const query = () => searchText().trim();

  const groups = createMemo(() =>
    CATALOG_KINDS.map((kind) => ({
      kind,
      items: searchCatalog(kind, query()),
    })).filter((group) => group.items.length > 0),
  );

  const total = createMemo(() =>
    groups().reduce((sum, group) => sum + group.items.length, 0),
  );

  const update = (value: string) =>
    setSearchParams(
      { search: value || undefined },
      { replace: true },
    );

  const submit = (event: SubmitEvent) => {
    event.preventDefault();
  };

  return (
    <div>
      <PageHeader
        title="Search"
        description="Find characters, lorebooks, creators, and tags."
      />

      <form
        onSubmit={submit}
        class="mb-6"
        role="search"
      >
        <SearchField
          id="page-search"
          value={searchText()}
          onValueChange={update}
          label="Search"
          placeholder="Search everything on Charia…"
          ariaLabel="Search everything"
        />
      </form>

      <p class="text-muted-foreground mb-6 text-sm">
        <Show when={query()} fallback={<span>{total()} results in the library</span>}>
          <span>
            {total()} result{total() === 1 ? "" : "s"} for “{query()}”
          </span>
        </Show>
      </p>

      <Show
        when={groups().length > 0}
        fallback={
          <Card>
            <CardContent class="flex flex-col items-center gap-3 py-12 text-center">
              <span class="bg-muted text-muted-foreground grid size-10 place-items-center rounded-full">
                <SearchIcon class="size-5" />
              </span>
              <div class="space-y-1">
                <p class="font-medium">Nothing matched “{query()}”</p>
                <p class="text-muted-foreground text-sm">
                  Try a broader term, a creator handle, or a tag.
                </p>
              </div>
            </CardContent>
          </Card>
        }
      >
        <div class="space-y-8">
          <For each={groups()}>
            {(group) => (
              <section class="space-y-3">
                <div class="flex items-baseline gap-2">
                  <h2 class="font-semibold tracking-tight">
                    {CATALOG_META[group.kind].title}
                  </h2>
                  <span class="text-muted-foreground text-sm">
                    {group.items.length}
                  </span>
                </div>
                <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <For each={group.items}>
                    {(item) => <CatalogCard item={item} kind={group.kind} />}
                  </For>
                </div>
              </section>
            )}
          </For>
        </div>
      </Show>
    </div>
  );
}
