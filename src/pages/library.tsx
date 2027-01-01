import { For, Loading, Show, createMemo, createSignal } from "solid-js";
import { type JSX } from "@solidjs/web";

import { CatalogCard } from "~/components/catalog-card";
import { CatalogFilterPanel } from "~/components/catalog-filter-panel";
import {
  BookIcon,
  BotIcon,
  HeartIcon,
  MessageIcon,
  PlusIcon,
  SearchIcon,
} from "~/components/icons";
import { KindSwitcher, type KindFilter } from "~/components/kind-switcher";
import { Pagination } from "~/components/pagination";
import { SectionLabel } from "~/components/section-label";
import { SessionCard } from "~/components/session-card";
import { Button, buttonVariants } from "~/components/ui/button";
import { Card, CardContent } from "~/components/ui/card";
import { matcher, LANGUAGES, type CatalogItem } from "~/lib/catalog";
import {
  PAGE_SIZE,
  firstParam,
  useCatalogFilters,
  type CatalogFilters,
} from "~/lib/catalog-filters";
import {
  fetchBots,
  fetchFavoriteIds,
  fetchLorebooks,
  fetchSessions,
  type BotSummary,
  type LorebookSummary,
  type SessionSummary,
} from "~/lib/content";
import { loadCatalogItems } from "~/lib/catalog-source";

export const MyBotsPage = () => (
  <OwnedLibrary
    kind="bots"
    title="My bots"
    createHref="/create_bot"
    createLabel="Create bot"
  />
);

export const MyLorebooksPage = () => (
  <OwnedLibrary
    kind="lorebooks"
    title="My lorebooks"
    createHref="/create_lorebook"
    createLabel="Create lorebook"
  />
);

export const MyFavoritesPage = () => <FavoritesLibrary />;

function botToCard(bot: BotSummary): CatalogItem {
  return {
    id: bot.slug,
    title: bot.name,
    description: bot.tagline || bot.description,
    byline: bot.byline,
    tags: bot.tags,
    languages: bot.languages?.length ? bot.languages : ["English"],
    meta: bot.nsfw ? "NSFW" : bot.visibility === "public" ? "Public" : bot.visibility === "unlisted" ? "Unlisted" : "Private",
    avatarUrl: bot.avatarUrl,
    nsfw: bot.nsfw,
    visibility: bot.visibility as CatalogItem["visibility"],
    createdAt: Number(bot.createdAt),
    stats: {
      totalTokens: bot.totalTokens ?? 0,
      likes: bot.likes ?? 0,
      dislikes: bot.dislikes ?? 0,
      favorites: bot.favorites ?? 0,
      sessions: bot.sessions ?? 0,
      messagesReceived: bot.messagesReceived ?? 0,
    },
  };
}

function lorebookToCard(book: LorebookSummary): CatalogItem {
  return {
    id: book.slug,
    title: book.name,
    description: book.summary || "No summary yet.",
    byline: book.byline,
    tags: book.tags,
    languages: book.languages?.length ? book.languages : ["English"],
    meta: book.nsfw
      ? "NSFW"
      : book.entryCount > 0
        ? `${book.entryCount} entries`
        : book.visibility === "public"
          ? "Public"
          : book.visibility === "unlisted"
            ? "Unlisted"
            : "Private",
    avatarUrl: book.avatarUrl,
    nsfw: book.nsfw,
    visibility: book.visibility as CatalogItem["visibility"],
    createdAt: Number(book.createdAt),
    stats: {
      totalTokens: book.totalTokens ?? 0,
      entries: book.entryCount,
      likes: book.likes ?? 0,
      dislikes: book.dislikes ?? 0,
      favorites: book.favorites ?? 0,
    },
  };
}

function sessionToCard(session: SessionSummary): CatalogItem {
  return {
    id: session.id,
    title: session.title
      ? `${session.bot.name} · ${session.title}`
      : session.bot.name,
    description: session.lastMessage || "",
    byline: session.bot.name,
    tags: [],
    languages: [...LANGUAGES],
    meta: "",
    avatarUrl: session.bot.avatarUrl,
    nsfw: session.bot.nsfw,
    createdAt: session.createdAt,
  };
}

/** Shared empty/filtered states for library listings. */
function LibraryEmpty(props: {
  icon: JSX.Element;
  title: string;
  description: string;
  action?: JSX.Element;
}) {
  return (
    <Card>
      <CardContent class="flex flex-col items-center gap-3 py-12 text-center">
        <span class="bg-muted text-muted-foreground grid size-10 place-items-center rounded-full">
          {props.icon}
        </span>
        <div class="space-y-1">
          <p class="font-medium">{props.title}</p>
          <p class="text-muted-foreground text-sm">{props.description}</p>
        </div>
        {props.action}
      </CardContent>
    </Card>
  );
}

function LibraryNoMatches(props: { onClear: () => void }) {
  return (
    <Card>
      <CardContent class="flex flex-col items-center gap-3 py-12 text-center">
        <span class="bg-muted text-muted-foreground grid size-10 place-items-center rounded-full">
          <SearchIcon class="size-5" />
        </span>
        <div class="space-y-1">
          <p class="font-medium">No matches found</p>
          <p class="text-muted-foreground text-sm">
            Try a different search or clear the filters.
          </p>
        </div>
        <Button variant="outline" onClick={props.onClear}>
          Clear filters
        </Button>
      </CardContent>
    </Card>
  );
}

interface LibraryResultsProps<T> {
  title: string;
  items: T[];
  filters: CatalogFilters;
  getItem: (entry: T) => CatalogItem;
  render: (entry: T) => JSX.Element;
  action?: JSX.Element;
  empty: JSX.Element;
  gridClass?: string;
  /** Extra scope state (e.g. kind switch) that counts as an active filter. */
  extraFiltered?: boolean;
  onClear?: () => void;
}

/** Section heading, paging, grid, and empty states matching the catalog pages. */
function LibraryResults<T>(props: LibraryResultsProps<T>) {
  const results = createMemo(() =>
    props.filters.applyFilters(
      props.items.filter((entry) =>
        matcher(props.filters.query())(props.getItem(entry)),
      ),
      props.getItem,
    ),
  );
  const pageCount = () =>
    Math.max(1, Math.ceil(results().length / PAGE_SIZE));
  const currentPage = () =>
    Math.min(Math.max(1, props.filters.page()), pageCount());
  const pageItems = () =>
    results().slice(
      (currentPage() - 1) * PAGE_SIZE,
      currentPage() * PAGE_SIZE,
    );
  const filtered = () =>
    Boolean(props.filters.query()) ||
    props.filters.filterCount() > 0 ||
    Boolean(props.extraFiltered);

  return (
    <div class="space-y-4">
      <SectionLabel title={props.title}>
        <span class="text-muted-foreground text-sm">
          {results().length} result{results().length === 1 ? "" : "s"}
        </span>
        {props.action}
      </SectionLabel>

      <Show
        when={results().length > 0}
        fallback={
          filtered() ? (
            <LibraryNoMatches
              onClear={() => (props.onClear ?? props.filters.clearAll)()}
            />
          ) : (
            props.empty
          )
        }
      >
        <Pagination
          page={currentPage()}
          pageCount={pageCount()}
          onPageChange={props.filters.setPage}
        />

        <div
          class={props.gridClass ?? "card-grid"}
        >
          <For each={pageItems()}>{(entry) => props.render(entry)}</For>
        </div>

        <Pagination
          page={currentPage()}
          pageCount={pageCount()}
          onPageChange={props.filters.setPage}
        />
      </Show>
    </div>
  );
}

function LibraryLoading() {
  return (
    <p class="text-muted-foreground py-12 text-center text-sm">Loading…</p>
  );
}

interface OwnedLibraryProps {
  kind: "bots" | "lorebooks";
  title: string;
  createHref: string;
  createLabel: string;
}

/** The signed-in user's own bots or lorebooks, loaded from the API. */
function OwnedLibrary(props: OwnedLibraryProps) {
  const filters = useCatalogFilters();
  const items = createMemo(async () => {
    try {
      return props.kind === "bots"
        ? (await fetchBots(true)).map(botToCard)
        : (await fetchLorebooks(true)).map(lorebookToCard);
    } catch {
      return [] as CatalogItem[];
    }
  });

  const createHref = () => props.createHref;
  const createLabel = () => props.createLabel;

  return (
    <div class="space-y-6">
      <CatalogFilterPanel
        filters={filters}
        kind={props.kind}
        idPrefix={`library-${props.kind}`}
        placeholder={`Search my ${props.kind}…`}
        ariaLabel={`Search my ${props.kind}`}
      />

      <Loading fallback={<LibraryLoading />}>
        <LibraryResults
          title={props.title}
          items={items()}
          filters={filters}
          getItem={(item) => item}
          render={(item) => (
            <CatalogCard
              item={item}
              kind={props.kind}
              editHref={`${props.kind === "bots" ? "/bots" : "/lorebooks"}/${encodeURIComponent(item.id)}/edit`}
            />
          )}
          empty={
            <LibraryEmpty
              icon={
                props.kind === "bots" ? (
                  <BotIcon class="size-5" />
                ) : (
                  <BookIcon class="size-5" />
                )
              }
              title="Nothing here yet"
              description={
                props.kind === "bots"
                  ? "Publish your first bot and it will show up here."
                  : "Publish your first lorebook and it will show up here."
              }
              action={
                <a
                  href={createHref()}
                  class={buttonVariants({ size: "sm" })}
                >
                  <PlusIcon class="size-4" />
                  {createLabel()}
                </a>
              }
            />
          }
        />
      </Loading>
    </div>
  );
}

function FavoritesLibrary() {
  const filters = useCatalogFilters();
  const kind = (): KindFilter => {
    const raw = firstParam(filters.searchParams.kind);
    return raw === "bots" || raw === "lorebooks" ? raw : "all";
  };
  const setKind = (next: KindFilter) => {
    filters.setPage(1);
    filters.setParam({ kind: next === "all" ? undefined : next });
  };
  const entries = createMemo(async () => {
    try {
      const favorites = await fetchFavoriteIds();
      const [bots, lorebooks] = await Promise.all([
        loadCatalogItems("bots"),
        loadCatalogItems("lorebooks"),
      ]);
      const botMap = new Map(bots.map((item) => [item.id, item]));
      const lorebookMap = new Map(lorebooks.map((item) => [item.id, item]));
      const list: {
        item: CatalogItem;
        kind: "bots" | "lorebooks";
      }[] = [];
      for (const favorite of favorites) {
        if (favorite.targetType === "bot") {
          const item = botMap.get(favorite.targetId);
          if (item) list.push({ item, kind: "bots" });
        } else {
          const item = lorebookMap.get(favorite.targetId);
          if (item) list.push({ item, kind: "lorebooks" });
        }
      }
      return list;
    } catch {
      return [] as { item: CatalogItem; kind: "bots" | "lorebooks" }[];
    }
  });

  const scoped = () =>
    entries().filter((entry) => kind() === "all" || entry.kind === kind());

  const title = () =>
    kind() === "all"
      ? "My favorites"
      : kind() === "bots"
        ? "Favorite bots"
        : "Favorite lorebooks";

  return (
    <div class="space-y-6">
      <CatalogFilterPanel
        filters={filters}
        kind={kind()}
        idPrefix="library-favorites"
        placeholder="Search favorites…"
        ariaLabel="Search favorites"
      >
        <KindSwitcher
          value={kind()}
          onChange={setKind}
          options={["all", "bots", "lorebooks"]}
          ariaLabel="Favorite type"
        />
      </CatalogFilterPanel>

      <Loading fallback={<LibraryLoading />}>
        <LibraryResults
          title={title()}
          items={scoped()}
          filters={filters}
          extraFiltered={kind() !== "all"}
          onClear={() => {
            filters.clearAll();
            setKind("all");
          }}
          getItem={(entry) => entry.item}
          render={(entry) => (
            <CatalogCard item={entry.item} kind={entry.kind} />
          )}
          empty={
            <LibraryEmpty
              icon={<HeartIcon class="size-5" />}
              title="No favorites yet"
              description="Favorite a bot or lorebook and it will show up here."
              action={
                <a href="/bots" class={buttonVariants({ size: "sm" })}>
                  Browse bots
                </a>
              }
            />
          }
        />
      </Loading>
    </div>
  );
}

export function MySessionsPage() {
  const filters = useCatalogFilters();
  const [deleted, setDeleted] = createSignal<string[]>([]);
  const list = createMemo(async () => {
    try {
      return await fetchSessions();
    } catch {
      return [] as SessionSummary[];
    }
  });
  const visible = () =>
    list().filter((session) => !deleted().includes(session.id));

  return (
    <div class="space-y-6">
      <CatalogFilterPanel
        filters={filters}
        kind="sessions"
        idPrefix="library-sessions"
        placeholder="Search my sessions…"
        ariaLabel="Search my sessions"
      />

      <Loading fallback={<LibraryLoading />}>
        <LibraryResults
          title="My sessions"
          items={visible()}
          filters={filters}
          getItem={sessionToCard}
          render={(session) => (
            <SessionCard
              session={session}
              onDeleted={(id) =>
                setDeleted((current) => [...current, id])
              }
            />
          )}
          empty={
            <LibraryEmpty
              icon={<MessageIcon class="size-5" />}
              title="No sessions yet"
              description="Open a bot and start chatting to create your first session."
              action={
                <a href="/bots" class={buttonVariants({ size: "sm" })}>
                  Browse bots
                </a>
              }
            />
          }
        />
      </Loading>
    </div>
  );
}
