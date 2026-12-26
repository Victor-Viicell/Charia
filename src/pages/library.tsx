import { For, Loading, Show, createMemo, createSignal } from "solid-js";

import { CatalogCard } from "~/components/catalog-card";
import {
  BookIcon,
  BotIcon,
  MessageIcon,
  PlusIcon,
} from "~/components/icons";
import { SectionLabel } from "~/components/section-label";
import { Button, buttonVariants } from "~/components/ui/button";
import { Card, CardContent } from "~/components/ui/card";
import {
  getCatalog,
  type CatalogItem,
  type CatalogKind,
} from "~/lib/catalog";
import {
  archiveSession,
  fetchBots,
  fetchFavoriteIds,
  fetchLorebooks,
  fetchSessions,
  type BotSummary,
  type LorebookSummary,
  type SessionSummary,
} from "~/lib/content";
import { relativeTime } from "~/lib/time";
import { loadCatalogItems } from "~/lib/catalog-source";

export interface LibraryPageProps {
  kind: CatalogKind;
  title: string;
  createHref?: string;
  createLabel?: string;
}

/** Grid page for the signed-in user's saved and authored items. */
export function LibraryPage(props: LibraryPageProps) {
  const items = () => getCatalog(props.kind);

  return (
    <div class="space-y-4">
      <SectionLabel title={props.title}>
        <span class="text-muted-foreground text-sm">
          {items().length} item{items().length === 1 ? "" : "s"}
        </span>
        <Show when={props.createHref}>
          <a
            href={props.createHref}
            class={buttonVariants({ variant: "ghost", size: "sm" })}
          >
            <PlusIcon class="size-4" />
            {props.createLabel ?? "Create"}
          </a>
        </Show>
      </SectionLabel>

      <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
        <For each={items()}>
          {(item) => <CatalogCard item={item} kind={props.kind} />}
        </For>
      </div>
    </div>
  );
}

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

function FavoritesLibrary() {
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

  return (
    <Loading fallback={<LibraryLoading />}>
      <div class="space-y-4">
        <SectionLabel title="My favorites">
          <span class="text-muted-foreground text-sm">
            {entries().length} item{entries().length === 1 ? "" : "s"}
          </span>
          <a
            href="/bots"
            class={buttonVariants({ variant: "ghost", size: "sm" })}
          >
            Find more
          </a>
        </SectionLabel>

        <Show
          when={entries().length > 0}
          fallback={
            <Card>
              <CardContent class="flex flex-col items-center gap-3 py-12 text-center">
                <span class="bg-muted text-muted-foreground grid size-10 place-items-center rounded-lg">
                  <BotIcon class="size-5" />
                </span>
                <div class="space-y-1">
                  <p class="font-medium">No favorites yet</p>
                  <p class="text-muted-foreground text-sm">
                    Favorite a bot or lorebook and it will show up here.
                  </p>
                </div>
                <a href="/bots" class={buttonVariants({ size: "sm" })}>
                  Browse bots
                </a>
              </CardContent>
            </Card>
          }
        >
          <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
            <For each={entries()}>
              {(entry) => <CatalogCard item={entry.item} kind={entry.kind} />}
            </For>
          </div>
        </Show>
      </div>
    </Loading>
  );
}

interface OwnedLibraryProps {
  kind: "bots" | "lorebooks";
  title: string;
  createHref: string;
  createLabel: string;
}

function botToCard(bot: BotSummary): CatalogItem {
  return {
    id: bot.slug,
    title: bot.name,
    description: bot.description,
    byline: bot.byline,
    tags: bot.tags,
    languages: bot.languages?.length ? bot.languages : ["English"],
    meta: bot.nsfw ? "NSFW" : bot.visibility === "public" ? "Public" : "Private",
    avatarUrl: bot.avatarUrl,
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
          : "Private",
    avatarUrl: book.avatarUrl,
    stats: {
      totalTokens: book.totalTokens ?? 0,
      entries: book.entryCount,
      likes: book.likes ?? 0,
      dislikes: book.dislikes ?? 0,
      favorites: book.favorites ?? 0,
    },
  };
}

/** The signed-in user's own bots or lorebooks, loaded from the API. */
function OwnedLibrary(props: OwnedLibraryProps) {
  const items = createMemo(async () => {
    try {
      return props.kind === "bots"
        ? (await fetchBots(true)).map(botToCard)
        : (await fetchLorebooks(true)).map(lorebookToCard);
    } catch {
      return [] as CatalogItem[];
    }
  });

  return (
    <Loading fallback={<LibraryLoading />}>
      <div class="space-y-4">
        <SectionLabel title={props.title}>
          <span class="text-muted-foreground text-sm">
            {items().length} item{items().length === 1 ? "" : "s"}
          </span>
          <a
            href={props.createHref}
            class={buttonVariants({ variant: "ghost", size: "sm" })}
          >
            <PlusIcon class="size-4" />
            {props.createLabel}
          </a>
        </SectionLabel>

        <Show
          when={items().length > 0}
          fallback={
            <Card>
              <CardContent class="flex flex-col items-center gap-3 py-12 text-center">
                <span class="bg-muted text-muted-foreground grid size-10 place-items-center rounded-lg">
                  {props.kind === "bots" ? (
                    <BotIcon class="size-5" />
                  ) : (
                    <BookIcon class="size-5" />
                  )}
                </span>
                <div class="space-y-1">
                  <p class="font-medium">Nothing here yet</p>
                  <p class="text-muted-foreground text-sm">
                    {props.kind === "bots"
                      ? "Publish your first bot and it will show up here."
                      : "Publish your first lorebook and it will show up here."}
                  </p>
                </div>
                <a href={props.createHref} class={buttonVariants({ size: "sm" })}>
                  <PlusIcon class="size-4" />
                  {props.createLabel}
                </a>
              </CardContent>
            </Card>
          }
        >
          <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
            <For each={items()}>
              {(item) => <CatalogCard item={item} kind={props.kind} />}
            </For>
          </div>
        </Show>
      </div>
    </Loading>
  );
}

function LibraryLoading() {
  return (
    <p class="text-muted-foreground py-12 text-center text-sm">Loading…</p>
  );
}

export function MySessionsPage() {
  const [archived, setArchived] = createSignal<string[]>([]);
  const list = createMemo(async () => {
    try {
      return await fetchSessions();
    } catch {
      return [] as SessionSummary[];
    }
  });
  const visible = () =>
    list().filter((session) => !archived().includes(session.id));

  const archive = (id: string) => {
    setArchived((current) => [...current, id]);
    void archiveSession(id).catch(() => {
      setArchived((current) => current.filter((entry) => entry !== id));
    });
  };

  return (
    <Loading fallback={<LibraryLoading />}>
      <div class="space-y-4">
        <SectionLabel title="My sessions">
          <span class="text-muted-foreground text-sm">
            {visible().length} item{visible().length === 1 ? "" : "s"}
          </span>
          <a
            href="/bots"
            class={buttonVariants({ variant: "ghost", size: "sm" })}
          >
            <PlusIcon class="size-4" />
            Start a session
          </a>
        </SectionLabel>

        <Show
          when={visible().length > 0}
          fallback={
            <Card>
              <CardContent class="flex flex-col items-center gap-3 py-12 text-center">
                <span class="bg-muted text-muted-foreground grid size-10 place-items-center rounded-lg">
                  <MessageIcon class="size-5" />
                </span>
                <div class="space-y-1">
                  <p class="font-medium">No sessions yet</p>
                  <p class="text-muted-foreground text-sm">
                    Open a bot and start chatting to create your first session.
                  </p>
                </div>
                <a href="/bots" class={buttonVariants({ size: "sm" })}>
                  Browse bots
                </a>
              </CardContent>
            </Card>
          }
        >
          <div class="space-y-3">
            <For each={visible()}>
              {(session) => (
                <Card>
                  <CardContent class="flex flex-col gap-3 sm:flex-row sm:items-center">
                    <span class="bg-primary/10 text-primary grid size-10 shrink-0 place-items-center rounded-lg">
                      <MessageIcon class="size-5" />
                    </span>
                    <div class="min-w-0 flex-1 space-y-1">
                      <div class="flex flex-wrap items-center gap-2">
                        <a
                          href={`/bots/${encodeURIComponent(session.bot.slug)}`}
                          class="font-medium hover:underline"
                        >
                          {session.bot.name}
                        </a>
                        <span class="text-muted-foreground text-xs">
                          Active {relativeTime(session.updatedAt)}
                        </span>
                      </div>
                      <p class="text-muted-foreground truncate text-sm">
                        {session.lastMessage || "No messages yet."}
                      </p>
                      <div class="text-muted-foreground flex items-center gap-3 text-xs">
                        <span class="flex items-center gap-1">
                          <MessageIcon class="size-3" />
                          {session.messageCount}{" "}
                          {session.messageCount === 1 ? "message" : "messages"}
                        </span>
                        <Show when={session.lorebook}>
                          {(lorebook) => <span>{lorebook().name}</span>}
                        </Show>
                      </div>
                    </div>
                    <div class="flex items-center gap-2 sm:flex-col">
                      <a
                        href={`/sessions/${encodeURIComponent(session.id)}`}
                        class={buttonVariants({ size: "sm" })}
                      >
                        Continue
                      </a>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => archive(session.id)}
                      >
                        Archive
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              )}
            </For>
          </div>
        </Show>
      </div>
    </Loading>
  );
}
