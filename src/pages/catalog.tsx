import { useSearchParams } from "@solidjs/router";
import { For, Show, createEffect, createMemo, createSignal } from "solid-js";

import { CatalogCard } from "~/components/catalog-card";
import { PlusIcon, SearchIcon } from "~/components/icons";
import { PageHeader } from "~/components/page-header";
import { Button, buttonVariants } from "~/components/ui/button";
import { Card, CardContent } from "~/components/ui/card";
import { Input } from "~/components/ui/input";
import {
  CATALOG_META,
  searchCatalog,
  type CatalogKind,
} from "~/lib/catalog";

const CREATE_ROUTE: Partial<Record<CatalogKind, string>> = {
  bots: "/create_bot",
  lorebooks: "/create_lorebook",
};

function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export interface CatalogPageProps {
  kind: CatalogKind;
}

/** Searchable grid shared by every browse route. */
export function CatalogPage(props: CatalogPageProps) {
  const meta = () => CATALOG_META[props.kind];
  const [searchParams, setSearchParams] = useSearchParams();
  const [input, setInput] = createSignal(firstParam(searchParams.search) ?? "");

  // Keep the field in sync when the query changes via back/forward or a link.
  createEffect(
    () => firstParam(searchParams.search) ?? "",
    (value) => {
      setInput(value);
    },
  );

  const query = () => firstParam(searchParams.search) ?? "";
  const results = createMemo(() => searchCatalog(props.kind, query()));
  const createHref = () => CREATE_ROUTE[props.kind];

  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    setSearchParams({ search: input().trim() || undefined });
  };

  const clear = () => {
    setInput("");
    setSearchParams({ search: undefined });
  };

  return (
    <div>
      <PageHeader title={meta().title} description={meta().description}>
        <Show when={createHref()}>
          {(href) => (
            <a href={href()} class={buttonVariants()}>
              <PlusIcon class="size-4" />
              {meta().createLabel}
            </a>
          )}
        </Show>
      </PageHeader>

      <form
        onSubmit={submit}
        class="mb-5 flex flex-col gap-2 sm:flex-row sm:items-center"
        role="search"
      >
        <div class="relative w-full sm:max-w-md">
          <SearchIcon class="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
          <Input
            value={input()}
            onValueChange={(value) => setInput(value)}
            placeholder={`Search ${meta().title.toLowerCase()}...`}
            aria-label={`Search ${meta().title.toLowerCase()}`}
            class="pl-9"
          />
        </div>
        <div class="flex items-center gap-2">
          <Button type="submit" class="flex-1 sm:flex-none">
            Search
          </Button>
          <Show when={query()}>
            <Button
              type="button"
              variant="ghost"
              class="flex-1 sm:flex-none"
              onClick={clear}
            >
              Clear
            </Button>
          </Show>
        </div>
      </form>

      <div class="text-muted-foreground mb-4 text-sm">
        <Show
          when={query()}
          fallback={<span>{results().length} results</span>}
        >
          <span>
            {results().length} result{results().length === 1 ? "" : "s"} for
            “{query()}”
          </span>
        </Show>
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
                  Try a different search or clear the filter.
                </p>
              </div>
              <Button variant="outline" onClick={clear}>
                Clear search
              </Button>
            </CardContent>
          </Card>
        }
      >
        <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <For each={results()}>
            {(item) => <CatalogCard item={item} kind={props.kind} />}
          </For>
        </div>
      </Show>
    </div>
  );
}

export const BotsPage = () => <CatalogPage kind="bots" />;
export const LorebooksPage = () => <CatalogPage kind="lorebooks" />;
export const PresetsPage = () => <CatalogPage kind="presets" />;
export const UsersPage = () => <CatalogPage kind="users" />;
export const TagsPage = () => <CatalogPage kind="tags" />;
