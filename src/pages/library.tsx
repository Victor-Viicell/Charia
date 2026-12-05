import { For } from "solid-js";

import { CatalogCard } from "~/components/catalog-card";
import {
  BookIcon,
  BotIcon,
  MessageIcon,
  PlusIcon,
  SlidersIcon,
} from "~/components/icons";
import { PageHeader } from "~/components/page-header";
import { Button, buttonVariants } from "~/components/ui/button";
import { Card, CardContent } from "~/components/ui/card";
import { getCatalog, type CatalogKind } from "~/lib/catalog";

export interface LibraryPageProps {
  kind: CatalogKind;
  title: string;
  description: string;
  createHref?: string;
  createLabel?: string;
}

/** Grid page for the signed-in user's saved and authored items. */
export function LibraryPage(props: LibraryPageProps) {
  const items = () => getCatalog(props.kind);

  return (
    <div>
      <PageHeader title={props.title} description={props.description}>
        <a
          href={props.createHref ?? "/create_bot"}
          class={buttonVariants({ variant: "outline" })}
        >
          <PlusIcon class="size-4" />
          {props.createLabel ?? "Create"}
        </a>
      </PageHeader>

      <p class="text-muted-foreground mb-4 text-sm">
        {items().length} item{items().length === 1 ? "" : "s"}
      </p>

      <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <For each={items()}>
          {(item) => <CatalogCard item={item} kind={props.kind} />}
        </For>
      </div>
    </div>
  );
}

export const MyBotsPage = () => (
  <LibraryPage
    kind="bots"
    title="My bots"
    description="Characters you've created or forked."
    createHref="/create_bot"
    createLabel="Create bot"
  />
);

export const MyLorebooksPage = () => (
  <LibraryPage
    kind="lorebooks"
    title="My lorebooks"
    description="Worlds and knowledge bases you maintain."
    createHref="/create_lorebook"
    createLabel="Create lorebook"
  />
);

export const MyPresetsPage = () => (
  <LibraryPage
    kind="presets"
    title="My presets"
    description="Generation settings you've saved."
    createHref="/presets"
    createLabel="Find presets"
  />
);

export const MyFavoritesPage = () => (
  <LibraryPage
    kind="bots"
    title="My favorites"
    description="Everything you've starred for later."
    createHref="/bots"
    createLabel="Find more"
  />
);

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
    <div>
      <PageHeader
        title="My sessions"
        description="Conversations in progress. Jump back in or start fresh."
      >
        <a href="/bots" class={buttonVariants({ variant: "outline" })}>
          <PlusIcon class="size-4" />
          Start a session
        </a>
      </PageHeader>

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
