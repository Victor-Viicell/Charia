import { useSearchParams } from "@solidjs/router";
import { For, Show, createEffect, createMemo, createSignal } from "solid-js";

import { CatalogCard } from "~/components/catalog-card";
import { SearchIcon } from "~/components/icons";
import { PageHeader } from "~/components/page-header";
import { Button } from "~/components/ui/button";
import { Card, CardContent } from "~/components/ui/card";
import { Input } from "~/components/ui/input";
import {
  CATALOG_META,
  searchCatalog,
  type CatalogKind,
} from "~/lib/catalog";

const KINDS: CatalogKind[] = ["bots", "lorebooks", "presets", "users", "tags"];

function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** Site-wide search across every catalog type. */
export function SearchPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [input, setInput] = createSignal(firstParam(searchParams.search) ?? "");

  createEffect(
    () => firstParam(searchParams.search) ?? "",
    (value) => {
      setInput(value);
    },
  );

  const query = () => firstParam(searchParams.search) ?? "";

  const groups = createMemo(() =>
    KINDS.map((kind) => ({
      kind,
      items: searchCatalog(kind, query()),
    })).filter((group) => group.items.length > 0),
  );

  const total = createMemo(() =>
    groups().reduce((sum, group) => sum + group.items.length, 0),
  );

  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    setSearchParams({ search: input().trim() || undefined });
  };

  return (
    <div>
      <PageHeader
        title="Search"
        description="Find characters, lorebooks, presets, creators, and tags."
      />

      <form
        onSubmit={submit}
        class="mb-6 flex flex-col gap-2 sm:flex-row sm:items-center"
        role="search"
      >
        <div class="relative w-full sm:max-w-xl">
          <SearchIcon class="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
          <Input
            value={input()}
            onValueChange={(value) => setInput(value)}
            placeholder="Search everything on Charia..."
            aria-label="Search everything"
            class="pl-9"
          />
        </div>
        <Button type="submit" class="w-full sm:w-auto">
          Search
        </Button>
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
