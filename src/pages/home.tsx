import {
  Errored,
  For,
  Loading,
  Show,
  createEffect,
  createMemo,
  createSignal,
} from "solid-js";

import { CatalogCard } from "~/components/catalog-card";
import { SessionCard } from "~/components/session-card";
import { SortSelect, type SortDirection } from "~/components/sort-select";
import { SectionLabel } from "~/components/section-label";
import { PaginatedList } from "~/components/pagination";
import { Button, buttonVariants } from "~/components/ui/button";
import { useAuth } from "~/lib/auth";
import type { CatalogItem } from "~/lib/catalog";
import { loadCatalogItems } from "~/lib/catalog-source";
import { fetchSessions, type SessionSummary } from "~/lib/content";
import { profilePreferences } from "~/lib/profile-preferences";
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

/** Engagement score for the Trending feed. */
function popularity(item: CatalogItem): number {
  const stats = item.stats ?? {};
  return (
    (stats.sessions ?? 0) * 4 +
    (stats.messagesReceived ?? 0) +
    (stats.likes ?? 0) * 2 +
    (stats.favorites ?? 0) * 3
  );
}

function HomeBotsFeed(props: {
  items: CatalogItem[];
  feed: FeedOption;
  direction: SortDirection;
  page: number;
  onPageChange: (page: number) => void;
}) {
  const bots = createMemo(() => {
    let items = [...props.items];
    const blocked = profilePreferences().blockedTags.map(tagKey);
    if (blocked.length > 0) {
      items = items.filter(
        (item) => !item.tags.some((tag) => blocked.includes(tagKey(tag))),
      );
    }
    if (props.feed === "timeline") {
      const followed = profilePreferences().followedTags;
      if (followed.length > 0) {
        const keys = new Set(followed.map(tagKey));
        items = items.filter((item) =>
          item.tags.some((tag) => keys.has(tagKey(tag))),
        );
      }
    }
    if (props.feed === "trending") {
      items.sort((a, b) => popularity(a) - popularity(b));
    }
    if (props.direction === "desc") items.reverse();
    return items;
  });

  return (
    <PaginatedList
      items={bots()}
      page={props.page}
      onPageChange={props.onPageChange}
    >
      {(pageBots) => (
        <div class="card-grid">
          <For each={pageBots}>
            {(item) => <CatalogCard item={item} kind="bots" />}
          </For>
        </div>
      )}
    </PaginatedList>
  );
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

  const catalogBots = createMemo(() => loadCatalogItems("bots"));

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
        <div class="card-grid-3">
          <Show
            when={recentSessions().length > 0}
            fallback={
              <p class="text-muted-foreground col-span-full rounded-lg border p-3 text-sm">
                No sessions yet. Open a bot and start chatting to see it here.
              </p>
            }
          >
            <For each={recentSessions()}>
              {(session) => (
                <SessionCard
                  session={session}
                  onDeleted={(id) =>
                    setRecentSessions((current) =>
                      current.filter((entry) => entry.id !== id),
                    )
                  }
                />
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

        <Errored
          fallback={(_error, reset) => (
            <div class="flex flex-col items-start gap-2">
              <p class="text-destructive text-sm">Couldn't load bots.</p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => reset()}
              >
                Try again
              </Button>
            </div>
          )}
        >
          <Loading
            fallback={
              <p class="text-muted-foreground text-sm">Loading bots…</p>
            }
          >
            <HomeBotsFeed
              items={catalogBots() as unknown as CatalogItem[]}
              feed={feed()}
              direction={direction()}
              page={page()}
              onPageChange={setPage}
            />
          </Loading>
        </Errored>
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
