import { For, Show, createMemo, createSignal } from "solid-js";

import { CatalogCard } from "~/components/catalog-card";
import {
  ArrowRightIcon,
  BookIcon,
  BotIcon,
  ChevronRightIcon,
  MessageIcon,
  PlusIcon,
  SparklesIcon,
} from "~/components/icons";
import { Button, buttonVariants } from "~/components/ui/button";
import { useAuth } from "~/lib/auth";
import { CATALOG, type CatalogItem } from "~/lib/catalog";
import { cn } from "~/lib/utils";
import { LandingPage } from "~/pages/landing";

const SESSIONS = [
  {
    id: "s-1",
    bot: "Lyra Starweaver",
    preview: "The star chart flickered, and she traced a line you were sure wasn't there yesterday.",
    time: "12 min ago",
  },
  {
    id: "s-2",
    bot: "Captain Vex",
    preview: "\"Okay, new plan. We don't run. We walk very quickly toward the explosion.\"",
    time: "2 hours ago",
  },
  {
    id: "s-3",
    bot: "Professor Fern",
    preview: "The orchid hummed when she watered it. She pretended not to notice you noticing.",
    time: "Yesterday",
  },
];

const FEED_OPTIONS = [
  { id: "trending", label: "Trending" },
  { id: "timeline", label: "Timeline" },
  { id: "latest", label: "Latest" },
] as const;

type FeedOption = (typeof FEED_OPTIONS)[number]["id"];

const PAGE_SIZE = 3;

/** Strip the unit so "18.2k chats" sorts as 18.2. */
function popularity(item: CatalogItem): number {
  const match = item.meta.match(/[\d.]+/);
  return match ? Number.parseFloat(match[0]) : 0;
}

/** The signed-in feed. Shared by `/` (when authenticated) and `/home`. */
export function HomeContent() {
  const auth = useAuth();
  const firstName = () => auth.user()?.displayName.split(" ")[0] ?? "there";
  const [feed, setFeed] = createSignal<FeedOption>("trending");
  const [page, setPage] = createSignal(1);

  const selectFeed = (option: FeedOption) => {
    setFeed(option);
    setPage(1);
  };

  const bots = createMemo(() => {
    const items = [...CATALOG.bots];
    switch (feed()) {
      case "trending":
        return items.sort((a, b) => popularity(b) - popularity(a));
      case "latest":
        return items.reverse();
      case "timeline":
        return items;
      default:
        return items;
    }
  });

  const pageCount = () => Math.max(1, Math.ceil(bots().length / PAGE_SIZE));
  const pageBots = () =>
    bots().slice((page() - 1) * PAGE_SIZE, page() * PAGE_SIZE);

  return (
    <div class="space-y-8">
      <header class="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div class="space-y-1">
          <div class="text-muted-foreground flex items-center gap-2 text-sm">
            <SparklesIcon class="text-primary size-4" />
            Your daily dose of story
          </div>
          <h1 class="text-2xl font-semibold tracking-tight">
            Welcome back, {firstName()}
          </h1>
          <p class="text-muted-foreground text-sm">
            Pick up where you left off or start something new.
          </p>
        </div>
        <div class="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap">
          <a href="/create_bot" class={cn(buttonVariants(), "w-full sm:w-auto")}>
            <PlusIcon class="size-4" />
            Create bot
          </a>
          <a
            href="/create_lorebook"
            class={cn(buttonVariants({ variant: "outline" }), "w-full sm:w-auto")}
          >
            <BookIcon class="size-4" />
            New lorebook
          </a>
        </div>
      </header>

      <section class="space-y-3">
        <div class="flex items-end justify-between gap-4">
          <div>
            <h2 class="font-semibold tracking-tight">Continue</h2>
            <p class="text-muted-foreground text-sm">
              Jump back into your latest conversations.
            </p>
          </div>
          <a
            href="/my_sessions"
            class={cn(buttonVariants({ variant: "ghost", size: "sm" }), "text-muted-foreground")}
          >
            All sessions
          </a>
        </div>
        <div class="space-y-2">
          <For each={SESSIONS.slice(0, 3)}>
            {(session) => (
              <a
                href="/my_sessions"
                class="hover:bg-muted/50 group flex items-center gap-3 rounded-lg border p-3 transition-colors"
              >
                <span class="bg-muted text-muted-foreground grid size-9 shrink-0 place-items-center rounded-lg">
                  <MessageIcon class="size-4" />
                </span>
                <div class="min-w-0 flex-1">
                  <div class="flex items-center gap-2">
                    <p class="truncate text-sm font-medium">{session.bot}</p>
                    <span class="text-muted-foreground text-xs whitespace-nowrap">
                      {session.time}
                    </span>
                  </div>
                  <p class="text-muted-foreground truncate text-sm">
                    {session.preview}
                  </p>
                </div>
                <ArrowRightIcon class="text-muted-foreground size-4 shrink-0 transition-transform group-hover:translate-x-0.5" />
              </a>
            )}
          </For>
        </div>
      </section>

      <section class="space-y-4">
        <div class="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 class="font-semibold tracking-tight">Discover bots</h2>
            <p class="text-muted-foreground text-sm">
              Characters the community can't stop talking to.
            </p>
          </div>
          <div class="flex w-fit max-w-full flex-wrap gap-1 rounded-lg bg-muted p-0.75">
            <For each={FEED_OPTIONS}>
              {(option) => (
                <button
                  type="button"
                  onClick={() => selectFeed(option.id)}
                  class={cn(
                    "rounded-md px-3 py-1 text-sm font-medium transition-colors",
                    feed() === option.id
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {option.label}
                </button>
              )}
            </For>
          </div>
        </div>

        <Show
          when={feed() === "timeline"}
          fallback={
            <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <For each={pageBots()}>
                {(item) => <CatalogCard item={item} kind="bots" />}
              </For>
            </div>
          }
        >
          <ol class="space-y-3">
            <For each={pageBots()}>
              {(item, index) => {
                const last = () => index() === pageBots().length - 1;
                return (
                  <li class="flex gap-4">
                    <div class="relative flex w-3 shrink-0 justify-center">
                      <Show when={pageBots().length > 1}>
                        <span
                          class={cn(
                            "bg-border absolute left-1/2 w-px -translate-x-1/2",
                            index() === 0 ? "top-6" : "-top-3",
                            last() ? "bottom-[calc(100%-36px)]" : "-bottom-3",
                          )}
                        />
                      </Show>
                      <span class="bg-primary ring-background relative mt-6 size-3 rounded-full ring-4" />
                    </div>
                    <a
                      href={`/bots/${item.id}`}
                      class="hover:bg-muted/50 group flex flex-1 items-center gap-3 rounded-lg border p-3 transition-colors"
                    >
                      <span class="bg-muted text-muted-foreground grid size-9 shrink-0 place-items-center rounded-lg">
                        <BotIcon class="size-4" />
                      </span>
                      <div class="min-w-0 flex-1">
                        <p class="truncate text-sm font-medium transition-colors group-hover:text-primary">
                          {item.title}
                        </p>
                        <p class="text-muted-foreground truncate text-sm">
                          {item.byline}
                        </p>
                      </div>
                      <span class="text-muted-foreground shrink-0 text-xs whitespace-nowrap">
                        {item.meta}
                      </span>
                    </a>
                  </li>
                );
              }}
            </For>
          </ol>
        </Show>

        <div class="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
          <p class="text-muted-foreground text-sm">
            Page <span class="text-foreground font-medium">{page()}</span> of{" "}
            {pageCount()}
          </p>
          <div class="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={page() === 1}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
            >
              <ChevronRightIcon class="size-4 rotate-180" />
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={page() === pageCount()}
              onClick={() => setPage((current) => Math.min(pageCount(), current + 1))}
            >
              Next
              <ChevronRightIcon class="size-4" />
            </Button>
          </div>
        </div>
      </section>
    </div>
  );
}

/** Canonical `/home` page. */
export function HomePage() {
  return <HomeContent />;
}

/** Site root: landing page when signed out, the feed when signed in. */
export function IndexPage() {
  const auth = useAuth();
  return (
    <Show when={auth.isAuthenticated()} fallback={<LandingPage />}>
      <HomeContent />
    </Show>
  );
}
