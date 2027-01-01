import { useSearchParams } from "@solidjs/router";
import { Errored, For, Loading, Show, createMemo } from "solid-js";

import { DropdownSelect } from "~/components/dropdown-select";
import {
  ArrowRightIcon,
  FilterIcon,
  SlidersIcon,
  TrophyIcon,
} from "~/components/icons";
import { PageHeader } from "~/components/page-header";
import { UserHandle } from "~/components/user-handle";
import { Button } from "~/components/ui/button";
import { Card, CardContent } from "~/components/ui/card";
import { useAuth } from "~/lib/auth";
import { fetchLeaderboard, type LeaderboardEntry } from "~/lib/content";
import { cn } from "~/lib/utils";

type SegmentId =
  | "messages-per-session"
  | "sessions-per-user"
  | "messages-per-card"
  | "cards"
  | "followers"
  | "favorites"
  | "most-liked"
  | "messages"
  | "sessions";

interface SegmentOption {
  id: SegmentId;
  label: string;
  column: string;
  value: (entry: LeaderboardEntry) => number;
  format: (value: number) => string;
}

function formatCount(value: number): string {
  return value.toLocaleString();
}

function formatRatio(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "0";
  const rounded = Math.round(value * 100) / 100;
  return rounded.toLocaleString(undefined, { maximumFractionDigits: 2 });
}

const SEGMENTS: SegmentOption[] = [
  {
    id: "messages-per-session",
    label: "Messages/Session",
    column: "Messages per Session",
    value: (entry) => entry.messagesPerSession,
    format: formatRatio,
  },
  {
    id: "sessions-per-user",
    label: "Sessions/User",
    column: "Sessions per User",
    value: (entry) => entry.sessionsPerUser,
    format: formatRatio,
  },
  {
    id: "messages-per-card",
    label: "Messages/Card",
    column: "Messages per Card",
    value: (entry) => entry.messagesPerCard,
    format: formatRatio,
  },
  {
    id: "cards",
    label: "Number of Cards",
    column: "Cards",
    value: (entry) => entry.cards,
    format: formatCount,
  },
  {
    id: "followers",
    label: "Number of Followers",
    column: "Followers",
    value: (entry) => entry.followers,
    format: formatCount,
  },
  {
    id: "favorites",
    label: "Number of Favorites",
    column: "Favorites",
    value: (entry) => entry.favorites,
    format: formatCount,
  },
  {
    id: "most-liked",
    label: "Most Liked Creator",
    column: "Net Likes",
    value: (entry) => entry.likes - entry.dislikes,
    format: formatCount,
  },
  {
    id: "messages",
    label: "Number of Messages",
    column: "Messages",
    value: (entry) => entry.messages,
    format: formatCount,
  },
  {
    id: "sessions",
    label: "Number of Sessions",
    column: "Sessions",
    value: (entry) => entry.sessions,
    format: formatCount,
  },
];

const SEGMENT_OPTIONS = SEGMENTS.map((option) => ({
  id: option.id as string,
  label: option.label,
}));

const LIMITS = [5, 10, 100] as const;
type LeaderboardLimit = (typeof LIMITS)[number];

const LIMIT_OPTIONS = LIMITS.map((value) => ({
  id: String(value),
  label: `Top ${value}`,
}));

function isSegment(value: string | undefined): value is SegmentId {
  return SEGMENTS.some((segment) => segment.id === value);
}

function isLimit(value: number): value is LeaderboardLimit {
  return (LIMITS as readonly number[]).includes(value);
}

function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function LeaderboardRow(props: {
  entry: LeaderboardEntry;
  value: number;
  rank: () => number;
  format: (value: number) => string;
}) {
  return (
    <a
      href={`/users/${encodeURIComponent(props.entry.username)}`}
      class="hover:bg-muted/50 group grid grid-cols-[minmax(2.5rem,auto)_minmax(0,1fr)_auto] items-center gap-4 px-4 py-3 transition-colors"
    >
      <span
        class={cn(
          "inline-flex h-8 min-w-8 shrink-0 items-center justify-center rounded-full px-2 text-sm font-semibold tabular-nums",
          props.rank() === 1
            ? "bg-yellow-500/15 text-yellow-600 dark:text-yellow-400"
            : props.rank() <= 3
              ? "bg-primary/10 text-primary"
              : "bg-muted text-muted-foreground",
        )}
      >
        {props.rank() === 1 ? <TrophyIcon class="size-4" /> : props.rank()}
      </span>
      <div class="min-w-0">
        <p class="truncate font-medium">{props.entry.displayName}</p>
        <UserHandle
          username={props.entry.username}
          plan={props.entry.plan}
          class="text-muted-foreground text-xs"
        />
      </div>
      <span class="text-right font-medium tabular-nums">
        {props.format(props.value)}
      </span>
    </a>
  );
}

function LeaderboardTable(props: {
  entries: LeaderboardEntry[];
  segment: SegmentOption;
  limit: LeaderboardLimit;
}) {
  const auth = useAuth();

  const ranked = createMemo(() => {
    const getValue = props.segment.value;
    return props.entries
      .filter(
        (entry) =>
          entry.cards > 0 ||
          entry.followers > 0 ||
          entry.favorites > 0 ||
          entry.likes > 0 ||
          entry.dislikes > 0 ||
          entry.sessions > 0 ||
          entry.messages > 0,
      )
      .map((entry) => ({ entry, value: getValue(entry) }))
      .sort(
        (a, b) =>
          b.value - a.value ||
          a.entry.username.localeCompare(b.entry.username),
      );
  });

  const rows = createMemo(() => ranked().slice(0, props.limit));

  const currentUserRow = createMemo(() => {
    const username = auth.user()?.username?.trim().toLowerCase();
    if (!username) return null;
    const index = ranked().findIndex(
      (row) => row.entry.username.toLowerCase() === username,
    );
    // Already shown in the top slice, or not ranked at all.
    if (index < 0 || index < props.limit) return null;
    return { row: ranked()[index]!, rank: index + 1 };
  });

  return (
    <Card>
      <CardContent class="p-0">
        <div class="text-muted-foreground border-border grid grid-cols-[minmax(2.5rem,auto)_minmax(0,1fr)_auto] items-center gap-4 border-b px-4 py-2.5 text-xs font-medium">
          <span>Rank</span>
          <span>Username</span>
          <span class="text-right">{props.segment.column}</span>
        </div>
        <Show
          when={rows().length > 0}
          fallback={
            <p class="text-muted-foreground px-4 py-8 text-center text-sm">
              No activity yet.
            </p>
          }
        >
          <div class="divide-y">
            <For each={rows()}>
              {(row, index) => (
                <LeaderboardRow
                  entry={row.entry}
                  value={row.value}
                  rank={() => index() + 1}
                  format={props.segment.format}
                />
              )}
            </For>
            <Show when={currentUserRow()}>
              {(currentRow) => (
                <LeaderboardRow
                  entry={currentRow().row.entry}
                  value={currentRow().row.value}
                  rank={() => currentRow().rank}
                  format={props.segment.format}
                />
              )}
            </Show>
          </div>
        </Show>
      </CardContent>
    </Card>
  );
}

export function LeaderboardPage() {
  const [searchParams, setSearchParams] = useSearchParams();

  const segment = createMemo<SegmentId>(() => {
    const value = firstParam(searchParams.segment);
    return isSegment(value) ? value : SEGMENTS[0]!.id;
  });

  const limit = createMemo<LeaderboardLimit>(() => {
    const parsed = Number(firstParam(searchParams.limit));
    return isLimit(parsed) ? parsed : 10;
  });

  const current = createMemo(
    () => SEGMENTS.find((option) => option.id === segment()) ?? SEGMENTS[0]!,
  );
  const entries = createMemo(() => fetchLeaderboard());

  const updateParams = (patch: {
    segment?: SegmentId;
    limit?: LeaderboardLimit;
  }) => {
    setSearchParams({
      segment: patch.segment ?? segment(),
      limit: String(patch.limit ?? limit()),
    });
  };

  return (
    <div class="w-full">
      <PageHeader
        title="Leaderboard"
        description="Top creators ranked by engagement and activity."
      />

      <div class="mb-6 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <DropdownSelect
          id="leaderboard-segment"
          label="Rank by"
          icon={<SlidersIcon class="text-muted-foreground size-4 shrink-0" />}
          value={segment()}
          options={SEGMENT_OPTIONS}
          onChange={(id) => {
            if (isSegment(id)) updateParams({ segment: id });
          }}
          class="w-full sm:w-80"
        />
        <DropdownSelect
          id="leaderboard-limit"
          label="Show"
          icon={<FilterIcon class="text-muted-foreground size-4 shrink-0" />}
          value={String(limit())}
          options={LIMIT_OPTIONS}
          onChange={(id) => {
            const parsed = Number(id);
            if (isLimit(parsed)) updateParams({ limit: parsed });
          }}
          class="w-full sm:w-52"
        />
      </div>

      <Errored
        fallback={(_error, reset) => (
          <div class="flex flex-col items-start gap-2">
            <p class="text-destructive text-sm">
              Couldn't load the leaderboard.
            </p>
            <Button variant="outline" size="sm" onClick={() => reset()}>
              Try again
            </Button>
          </div>
        )}
      >
        <Loading
          fallback={<p class="text-muted-foreground text-sm">Loading…</p>}
        >
          <LeaderboardTable
            entries={entries() as unknown as LeaderboardEntry[]}
            segment={current()}
            limit={limit()}
          />
        </Loading>
      </Errored>

      <div class="mt-4 text-center">
        <a
          href="/users"
          class="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-sm"
        >
          Browse all creators
          <ArrowRightIcon class="size-3.5" />
        </a>
      </div>
    </div>
  );
}
