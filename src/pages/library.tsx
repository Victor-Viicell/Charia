import { For, Loading, Show, createMemo } from "solid-js";

import { CatalogCard } from "~/components/catalog-card";
import {
  BookIcon,
  BotIcon,
  MessageIcon,
  PlusIcon,
  SlidersIcon,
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
  fetchBots,
  fetchLorebooks,
  type BotSummary,
  type LorebookSummary,
} from "~/lib/content";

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

      <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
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

export const MyFavoritesPage = () => (
  <LibraryPage
    kind="bots"
    title="My favorites"
    createHref="/bots"
    createLabel="Find more"
  />
);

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
          <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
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

const SESSIONS = [
  {
    id: "s-1",
    bot: "Lyra Starweaver",
    botId: "lyra-starweaver",
    lorebook: "Aetheria Atlas",
    preview:
      "The star chart flickered, and she traced a line you were sure wasn't there yesterday.",
    time: "Active 12 min ago",
    turns: 42,
    icon: BotIcon,
  },
  {
    id: "s-2",
    bot: "Captain Vex",
    botId: "captain-vex",
    lorebook: "Stellar Frontier",
    preview:
      "\"Okay, new plan. We don't run. We walk very quickly toward the explosion.\"",
    time: "Active 2 hours ago",
    turns: 118,
    icon: BotIcon,
  },
  {
    id: "s-3",
    bot: "Professor Fern",
    botId: "professor-fern",
    lorebook: "No lorebook",
    preview:
      "The orchid hummed when she watered it. She pretended not to notice you noticing.",
    time: "Active yesterday",
    turns: 27,
    icon: BookIcon,
  },
  {
    id: "s-4",
    bot: "Mika-9",
    botId: "mika-9",
    lorebook: "Neon Undercity",
    preview:
      "\"I have been thinking about the word 'home.' It is doing something strange to my cooling cycle.\"",
    time: "Active 3 days ago",
    turns: 64,
    icon: SlidersIcon,
  },
];

export function MySessionsPage() {
  return (
    <div class="space-y-4">
      <SectionLabel title="My sessions">
        <a href="/bots" class={buttonVariants({ variant: "ghost", size: "sm" })}>
          <PlusIcon class="size-4" />
          Start a session
        </a>
      </SectionLabel>

      <div class="space-y-3">
        <For each={SESSIONS}>
          {(session) => {
            const Icon = session.icon;
            return (
              <Card>
                <CardContent class="flex flex-col gap-3 sm:flex-row sm:items-center">
                  <span class="bg-primary/10 text-primary grid size-10 shrink-0 place-items-center rounded-lg">
                    <Icon class="size-5" />
                  </span>
                  <div class="min-w-0 flex-1 space-y-1">
                    <div class="flex flex-wrap items-center gap-2">
                      <p class="font-medium">{session.bot}</p>
                      <span class="text-muted-foreground text-xs">
                        {session.time}
                      </span>
                    </div>
                    <p class="text-muted-foreground truncate text-sm">
                      {session.preview}
                    </p>
                    <div class="text-muted-foreground flex items-center gap-3 text-xs">
                      <span>{session.lorebook}</span>
                      <span class="flex items-center gap-1">
                        <MessageIcon class="size-3" />
                        {session.turns} turns
                      </span>
                    </div>
                  </div>
                  <div class="flex items-center gap-2 sm:flex-col">
                    <a
                      href={`/bots/${session.botId}`}
                      class={buttonVariants({ size: "sm" })}
                    >
                      Continue
                    </a>
                    <Button variant="ghost" size="sm">
                      Archive
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          }}
        </For>
      </div>
    </div>
  );
}
