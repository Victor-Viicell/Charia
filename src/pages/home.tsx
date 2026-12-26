import { For, Show, createEffect, createMemo, createSignal } from "solid-js";

import { CatalogCard } from "~/components/catalog-card";
import {
  ArrowRightIcon,
  MessageIcon,
} from "~/components/icons";
import { SortSelect, type SortDirection } from "~/components/sort-select";
import { SectionLabel } from "~/components/section-label";
import { PaginatedList } from "~/components/pagination";
import { buttonVariants } from "~/components/ui/button";
import { useAuth } from "~/lib/auth";
import { CATALOG, type CatalogItem } from "~/lib/catalog";
import { fetchSessions, type SessionSummary } from "~/lib/content";
import { profilePreferences } from "~/lib/profile-preferences";
import { relativeTime } from "~/lib/time";
import { tagKey } from "~/lib/tag-format";
import { LandingPage } from "~/pages/landing";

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

/** Strip the unit so "18.2k chats" sorts as 18.2. */
function popularity(item: CatalogItem): number {
  const match = item.meta.match(/[\d.]+/);
  return match ? Number.parseFloat(match[0]) : 0;
}

/** The signed-in feed. Shared by `/` (when authenticated) and `/home`. */
export function HomeContent() {
  const auth = useAuth();
  const [feed, setFeed] = createSignal<FeedOption>("trending");
  const [direction, setDirection] = createSignal<SortDirection>("desc");
  const [page, setPage] = createSignal(1);
  const [recentSessions, setRecentSessions] = createSignal<SessionSummary[]>([]);
  let sessionsSeq = 0;

  createEffect(
    () => auth.isAuthenticated(),
    (authenticated) => {
      if (!authenticated) return;
      const seq = ++sessionsSeq;
      void fetchSessions()
        .then((sessions) => {
          if (seq === sessionsSeq) setRecentSessions(sessions.slice(0, 3));
        })
        .catch(() => undefined);
    },
  );

  const selectFeed = (option: FeedOption) => {
    setFeed(option);
    setDirection(FEED_DIRECTION[option]);
    setPage(1);
  };

  const bots = createMemo(() => {
    let items = [...CATALOG.bots];
    const blocked = profilePreferences().blockedTags.map(tagKey);
    if (blocked.length > 0) {
      items = items.filter(
        (item) => !item.tags.some((tag) => blocked.includes(tagKey(tag))),
      );
    }
    if (feed() === "timeline") {
      const followed = profilePreferences().followedTags;
      if (followed.length > 0) {
        const keys = new Set(followed.map(tagKey));
        items = items.filter((item) =>
          item.tags.some((tag) => keys.has(tagKey(tag))),
        );
      }
    }
    if (feed() === "trending") {
      items.sort((a, b) => popularity(a) - popularity(b));
    }
    if (direction() === "desc") items.reverse();
    return items;
  });

  return (
    <div class="space-y-8">
      <section class="space-y-3">
        <SectionLabel title="Continue">
          <a
            href="/my_sessions"
            class={buttonVariants({ variant: "ghost", size: "sm" })}
          >
            All sessions
          </a>
        </SectionLabel>
        <div class="space-y-2">
          <Show
            when={recentSessions().length > 0}
            fallback={
              <p class="text-muted-foreground rounded-lg border p-3 text-sm">
                No sessions yet. Open a bot and start chatting to see it here.
              </p>
            }
          >
            <For each={recentSessions()}>
              {(session) => (
                <a
                  href={`/sessions/${encodeURIComponent(session.id)}`}
                  class="hover:bg-muted/50 group flex items-center gap-3 rounded-lg border p-3 transition-colors"
                >
                  <span class="bg-muted text-muted-foreground grid size-9 shrink-0 place-items-center rounded-lg">
                    <MessageIcon class="size-4" />
                  </span>
                  <div class="min-w-0 flex-1">
                    <div class="flex items-center gap-2">
                      <p class="truncate text-sm font-medium">
                        {session.bot.name}
                      </p>
                      <span class="text-muted-foreground text-xs whitespace-nowrap">
                        {relativeTime(session.updatedAt)}
                      </span>
                    </div>
                    <p class="text-muted-foreground truncate text-sm">
                      {session.lastMessage || "No messages yet."}
                    </p>
                  </div>
                  <ArrowRightIcon class="text-muted-foreground size-4 shrink-0 transition-transform group-hover:translate-x-0.5" />
                </a>
              )}
            </For>
          </Show>
        </div>
      </section>

      <section class="space-y-4">
        <SectionLabel title="Discover bots" />

        <SortSelect
          options={FEED_OPTIONS}
          value={feed()}
          onChange={(id) => selectFeed(id as FeedOption)}
          direction={direction()}
          onDirectionChange={setDirection}
        />

        <PaginatedList items={bots()} page={page()} onPageChange={setPage}>
          {(pageBots) => (
            <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
              <For each={pageBots}>
                {(item) => <CatalogCard item={item} kind="bots" />}
              </For>
            </div>
          )}
        </PaginatedList>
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
