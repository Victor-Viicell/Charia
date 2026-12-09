import { For, Show, createMemo, createSignal } from "solid-js";

import { CatalogCard } from "~/components/catalog-card";
import {
  ArrowRightIcon,
  ChevronRightIcon,
  MessageIcon,
} from "~/components/icons";
import { SortSelect, type SortDirection } from "~/components/sort-select";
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

/** Each order has a natural direction; the toggle flips it. */
const FEED_DIRECTION: Record<FeedOption, SortDirection> = {
  trending: "desc",
  timeline: "asc",
  latest: "desc",
};

const PAGE_SIZE = 3;

/** Strip the unit so "18.2k chats" sorts as 18.2. */
function popularity(item: CatalogItem): number {
  const match = item.meta.match(/[\d.]+/);
  return match ? Number.parseFloat(match[0]) : 0;
}

/** The signed-in feed. Shared by `/` (when authenticated) and `/home`. */
export function HomeContent() {
  const [feed, setFeed] = createSignal<FeedOption>("trending");
  const [direction, setDirection] = createSignal<SortDirection>("desc");
  const [page, setPage] = createSignal(1);

  const selectFeed = (option: FeedOption) => {
    setFeed(option);
    setDirection(FEED_DIRECTION[option]);
    setPage(1);
  };

  const bots = createMemo(() => {
    const items = [...CATALOG.bots];
    if (feed() === "trending") {
      items.sort((a, b) => popularity(a) - popularity(b));
    }
    if (direction() === "desc") items.reverse();
    return items;
  });

  const pageCount = () => Math.max(1, Math.ceil(bots().length / PAGE_SIZE));
  const pageBots = () =>
    bots().slice((page() - 1) * PAGE_SIZE, page() * PAGE_SIZE);

  return (
    <div class="space-y-8">
      <section class="space-y-3">
        <div class="flex items-center justify-between gap-4">
          <h2 class="font-semibold tracking-tight">Continue</h2>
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
        <h2 class="font-semibold tracking-tight">Discover bots</h2>

        <SortSelect
          options={FEED_OPTIONS}
          value={feed()}
          onChange={(id) => selectFeed(id as FeedOption)}
          direction={direction()}
          onDirectionChange={setDirection}
        />

        <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <For each={pageBots()}>
            {(item) => <CatalogCard item={item} kind="bots" />}
          </For>
        </div>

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
