import { useSearchParams } from "@solidjs/router";
import { For, createMemo } from "solid-js";

import { ArrowRightIcon, ChevronRightIcon, TrophyIcon } from "~/components/icons";
import { PageHeader } from "~/components/page-header";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card, CardContent } from "~/components/ui/card";
import { cn } from "~/lib/utils";

const SEGMENTS = [
  { id: "bots", label: "Bots", base: "/bots" },
  { id: "creators", label: "Creators", base: "/users" },
  { id: "lorebooks", label: "Lorebooks", base: "/lorebooks" },
] as const;

type Segment = (typeof SEGMENTS)[number]["id"];

interface Entry {
  id: string;
  title: string;
  byline: string;
  score: string;
}

const LEADERBOARD: Record<Segment, Entry[]> = {
  bots: [
    { id: "the-hollow-king", title: "The Hollow King", byline: "@grimoire", score: "21.6k chats" },
    { id: "lyra-starweaver", title: "Lyra Starweaver", byline: "@novaquill", score: "18.2k chats" },
    { id: "captain-vex", title: "Captain Vex", byline: "@orbitdrift", score: "12.7k chats" },
    { id: "professor-fern", title: "Professor Fern", byline: "@greenhouse", score: "9.4k chats" },
    { id: "mika-9", title: "Mika-9", byline: "@circuitbloom", score: "7.8k chats" },
    { id: "sable-quill", title: "Sable Quill", byline: "@inkwell", score: "6.1k chats" },
  ],
  creators: [
    { id: "grimoire", title: "Grimoire", byline: "Dark fantasy", score: "31 bots" },
    { id: "novaquill", title: "Nova Quill", byline: "Worldbuilding", score: "24 bots" },
    { id: "orbitdrift", title: "Orbit Drift", byline: "Sci-fi", score: "17 bots" },
    { id: "circuitbloom", title: "Circuit Bloom", byline: "Androids", score: "14 bots" },
    { id: "greenhouse", title: "Greenhouse", byline: "Cozy", score: "12 bots" },
    { id: "inkwell", title: "Inkwell", byline: "Mystery", score: "9 bots" },
  ],
  lorebooks: [
    { id: "aetheria-atlas", title: "Aetheria Atlas", byline: "@novaquill", score: "142 entries" },
    { id: "courts-of-glass", title: "Courts of Glass", byline: "@verdant", score: "120 entries" },
    { id: "neon-undercity", title: "Neon Undercity", byline: "@orbitdrift", score: "98 entries" },
    { id: "the-long-winter", title: "The Long Winter", byline: "@grimoire", score: "76 entries" },
    { id: "stellar-frontier", title: "Stellar Frontier", byline: "@circuitbloom", score: "64 entries" },
    { id: "hollow-market", title: "Hollow Market", byline: "@inkwell", score: "53 entries" },
  ],
};

function isSegment(value: string | undefined): value is Segment {
  return SEGMENTS.some((segment) => segment.id === value);
}

function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export function LeaderboardPage() {
  const [searchParams, setSearchParams] = useSearchParams();

  const segment = createMemo<Segment>(() => {
    const value = firstParam(searchParams.segment);
    return isSegment(value) ? value : "bots";
  });

  const current = createMemo(() => SEGMENTS.find((s) => s.id === segment())!);
  const entries = createMemo(() => LEADERBOARD[segment()]);

  return (
    <div>
      <PageHeader
        title="Leaderboard"
        description="The most-read bots, creators, and lorebooks right now."
      />

      <div class="mb-6 flex w-fit max-w-full flex-wrap gap-1 overflow-x-auto rounded-lg bg-muted p-[3px]">
        <For each={SEGMENTS}>
          {(option) => (
            <Button
              size="sm"
              variant={segment() === option.id ? "secondary" : "ghost"}
              class={cn(
                segment() === option.id && "bg-background shadow-sm",
              )}
              onClick={() => setSearchParams({ segment: option.id })}
            >
              {option.label}
            </Button>
          )}
        </For>
      </div>

      <Card>
        <CardContent class="p-0">
          <div class="divide-y">
            <For each={entries()}>
              {(entry, index) => {
                const rank = index() + 1;
                return (
                  <a
                    href={`${current().base}/${entry.id}`}
                    class="hover:bg-muted/50 group flex items-center gap-4 px-4 py-3 transition-colors"
                  >
                    <span
                      class={cn(
                        "grid size-8 shrink-0 place-items-center rounded-full text-sm font-semibold tabular-nums",
                        rank === 1
                          ? "bg-yellow-500/15 text-yellow-600 dark:text-yellow-400"
                          : rank <= 3
                            ? "bg-primary/10 text-primary"
                            : "bg-muted text-muted-foreground",
                      )}
                    >
                      {rank === 1 ? <TrophyIcon class="size-4" /> : rank}
                    </span>
                    <div class="min-w-0 flex-1">
                      <p class="truncate font-medium">{entry.title}</p>
                      <p class="text-muted-foreground truncate text-xs">
                        {entry.byline}
                      </p>
                    </div>
                    <Badge variant="outline" class="hidden sm:inline-flex">
                      {entry.score}
                    </Badge>
                    <ChevronRightIcon class="text-muted-foreground size-4 shrink-0 transition-transform group-hover:translate-x-0.5" />
                  </a>
                );
              }}
            </For>
          </div>
        </CardContent>
      </Card>

      <div class="mt-4 text-center">
        <a
          href={current().base}
          class="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-sm"
        >
          Browse all {current().label.toLowerCase()}
          <ArrowRightIcon class="size-3.5" />
        </a>
      </div>
    </div>
  );
}
