import { useParams } from "@solidjs/router";
import { For, Show, createEffect, createMemo, createSignal } from "solid-js";
import { type JSX } from "@solidjs/web";

import {
  BookIcon,
  BotIcon,
  ChevronRightIcon,
  CircleXIcon,
  FlagIcon,
  PencilIcon,
  SearchIcon,
  TagIcon,
  UserIcon,
  UserPlusIcon,
  type IconProps,
} from "~/components/icons";
import { ReportDialog } from "~/components/report-dialog";
import { NotFoundPanel } from "~/pages/not-found";
import { Avatar, AvatarFallback, AvatarImage } from "~/components/ui/avatar";
import { Badge } from "~/components/ui/badge";
import { Button, buttonVariants } from "~/components/ui/button";
import { Card, CardContent } from "~/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { SearchField } from "~/components/search-field";
import { TagField } from "~/components/tag-field";
import { getInitials } from "~/components/layout/app-shell";
import { useAuth } from "~/lib/auth";
import { findCatalogItem } from "~/lib/catalog";
import {
  fetchBots,
  fetchLorebooks,
  type BotSummary,
  type LorebookSummary,
} from "~/lib/content";
import { loadPersonas, personas } from "~/lib/personas";
import { profilePreferences } from "~/lib/profile-preferences";
import { cn } from "~/lib/utils";

type UserTab = "characters" | "lorebooks" | "personas";
type SortId = "latest" | "alphabetical";

const TABS: readonly { id: UserTab; label: string }[] = [
  { id: "characters", label: "Characters" },
  { id: "lorebooks", label: "Lorebooks" },
  { id: "personas", label: "Personas" },
];

const SORT_ITEMS: { value: SortId; label: string }[] = [
  { value: "latest", label: "Creation Time" },
  { value: "alphabetical", label: "A–Z" },
];

const PAGE_SIZE = 5;
const DAY = 24 * 60 * 60 * 1000;

/** "Today", "3 days ago", "5 weeks ago" — the card's right-hand metadata. */
function sinceLabel(timestamp: number): string {
  if (!timestamp) return "";
  const days = Math.floor((Date.now() - timestamp) / DAY);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  if (days < 30) {
    const weeks = Math.floor(days / 7);
    return `${weeks} week${weeks === 1 ? "" : "s"} ago`;
  }
  if (days < 365) {
    const months = Math.floor(days / 30);
    return `${months} month${months === 1 ? "" : "s"} ago`;
  }
  const years = Math.floor(days / 365);
  return `${years} year${years === 1 ? "" : "s"} ago`;
}

type CardKind = "characters" | "lorebooks" | "personas";

interface UserCardItem {
  id: string;
  href?: string;
  title: string;
  description: string;
  tags: string[];
  avatarUrl: string | null;
  createdAt: number;
  nsfw: boolean;
  meta?: string;
  kind: CardKind;
}

const KIND_FALLBACK_ICON: Record<CardKind, (props: IconProps) => JSX.Element> = {
  characters: BotIcon,
  lorebooks: BookIcon,
  personas: UserIcon,
};

function UserContentCard(props: { item: UserCardItem }) {
  const FallbackIcon = KIND_FALLBACK_ICON[props.item.kind];
  const cardClass =
    "group block rounded-xl border border-border bg-card p-3 transition-colors hover:border-primary/40 hover:bg-muted/40 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none";

  const body = (
    <div class="flex gap-3">
      <div class="bg-muted text-muted-foreground grid size-20 shrink-0 place-items-center overflow-hidden rounded-lg">
        <Show
          when={props.item.avatarUrl}
          fallback={<FallbackIcon class="size-8" />}
        >
          {(src) => (
            <img
              src={src() ?? ""}
              alt=""
              loading="lazy"
              class="size-full object-cover"
            />
          )}
        </Show>
      </div>

      <div class="min-w-0 flex-1 space-y-1.5">
        <div class="flex items-start justify-between gap-2">
          <h3 class="min-w-0 truncate text-base leading-tight font-semibold transition-colors group-hover:text-primary">
            {props.item.title}
          </h3>
          <div class="flex shrink-0 items-center gap-1.5">
            <Show when={props.item.nsfw}>
              <Badge variant="destructive">NSFW</Badge>
            </Show>
            <Show when={props.item.meta}>
              <span class="text-muted-foreground text-xs whitespace-nowrap">
                {props.item.meta}
              </span>
            </Show>
          </div>
        </div>

        <Show when={props.item.description}>
          <p class="text-muted-foreground line-clamp-2 text-sm leading-relaxed">
            {props.item.description}
          </p>
        </Show>

        <Show when={props.item.tags.length > 0}>
          <div class="flex flex-wrap items-center gap-1.5">
            <For each={props.item.tags.slice(0, 4)}>
              {(tag) => (
                <Badge variant="secondary" class="font-normal">
                  {tag}
                </Badge>
              )}
            </For>
          </div>
        </Show>
      </div>
    </div>
  );

  return (
    <Show when={props.item.href} fallback={<div class={cardClass}>{body}</div>}>
      {(href) => (
        <a href={href()} class={cardClass}>
          {body}
        </a>
      )}
    </Show>
  );
}

export function UserDetailPage() {
  const params = useParams();
  const auth = useAuth();

  const handle = () => (params.user_username ?? "").trim();
  const handleKey = () => handle().toLowerCase();

  const isSelf = () => {
    const username = auth.user()?.username?.toLowerCase();
    return Boolean(username && username === handleKey());
  };

  const fixture = createMemo(() => findCatalogItem("users", handle()));
  const exists = () => isSelf() || Boolean(fixture());

  const displayName = () => {
    if (isSelf()) return auth.user()?.displayName || handle();
    return fixture()?.title ?? handle();
  };
  const username = () => (isSelf() ? (auth.user()?.username ?? handle()) : handle());
  const avatarUrl = () =>
    isSelf() ? (auth.user()?.avatarUrl ?? null) : null;
  const bio = () => {
    if (isSelf()) {
      return profilePreferences().bio || "This is your public profile.";
    }
    return fixture()?.description ?? "";
  };
  const joinedLabel = () => {
    if (!isSelf()) return "";
    const joinedAt = auth.user()?.joinedAt;
    if (!joinedAt) return "";
    const date = new Date(joinedAt);
    if (Number.isNaN(date.getTime())) return "";
    return date.toLocaleDateString(undefined, {
      month: "short",
      year: "numeric",
    });
  };

  const [tab, setTab] = createSignal<UserTab>("characters");
  const [search, setSearch] = createSignal("");
  const [includedTags, setIncludedTags] = createSignal<string[]>([]);
  const [sort, setSort] = createSignal<SortId>("latest");
  const [page, setPage] = createSignal(1);

  const [following, setFollowing] = createSignal(false);
  const [blocked, setBlocked] = createSignal(false);
  const [reportOpen, setReportOpen] = createSignal(false);
  const followerCount = () => (following() ? 1 : 0);

  const [botList, setBotList] = createSignal<BotSummary[]>([]);
  const [lorebookList, setLorebookList] = createSignal<LorebookSummary[]>([]);
  const [contentLoading, setContentLoading] = createSignal(true);
  const [contentError, setContentError] = createSignal<string | null>(null);
  const [personasLoading, setPersonasLoading] = createSignal(false);
  let contentSeq = 0;

  createEffect(
    () => [handleKey(), isSelf()] as const,
    ([key, self]) => {
      if (!key) return;
      const seq = ++contentSeq;
      setContentLoading(true);
      setContentError(null);

      const matchesOwner = (ownerUsername: string | null, byline: string) => {
        if (self) return true;
        if (ownerUsername) return ownerUsername.toLowerCase() === key;
        return byline.replace(/^@/, "").toLowerCase() === key;
      };

      void Promise.all([fetchBots(self), fetchLorebooks(self)])
        .then(([bots, lorebooks]) => {
          if (seq !== contentSeq) return;
          setBotList(
            bots.filter((bot) => matchesOwner(bot.ownerUsername, bot.byline)),
          );
          setLorebookList(
            lorebooks.filter((book) =>
              matchesOwner(book.ownerUsername, book.byline),
            ),
          );
        })
        .catch((error) => {
          if (seq !== contentSeq) return;
          setContentError(
            error instanceof Error
              ? error.message
              : "Could not load this creator's content.",
          );
        })
        .finally(() => {
          if (seq === contentSeq) setContentLoading(false);
        });
    },
  );

  createEffect(
    () => (isSelf() ? auth.user()?.email : undefined),
    (email) => {
      if (!email) return;
      setPersonasLoading(true);
      void loadPersonas(email, true)
        .catch(() => undefined)
        .finally(() => setPersonasLoading(false));
    },
  );

  // Any change to the tab or a filter starts again from page one.
  createEffect(
    () => [tab(), search(), includedTags().join(","), sort()] as const,
    () => {
      setPage(1);
    },
  );

  const characterItems = createMemo<UserCardItem[]>(() =>
    botList().map((bot) => ({
      id: bot.slug,
      href: `/bots/${encodeURIComponent(bot.slug)}`,
      title: bot.name,
      description: bot.tagline || bot.description,
      tags: bot.tags,
      avatarUrl: bot.avatarUrl,
      createdAt: Number(bot.createdAt),
      nsfw: bot.nsfw,
      meta: sinceLabel(Number(bot.createdAt)),
      kind: "characters",
    })),
  );

  const lorebookItems = createMemo<UserCardItem[]>(() =>
    lorebookList().map((book) => ({
      id: book.slug,
      href: `/lorebooks/${encodeURIComponent(book.slug)}`,
      title: book.name,
      description: book.summary,
      tags: book.tags,
      avatarUrl: book.avatarUrl,
      createdAt: Number(book.createdAt),
      nsfw: book.nsfw,
      meta: sinceLabel(Number(book.createdAt)),
      kind: "lorebooks",
    })),
  );

  const personaItems = createMemo<UserCardItem[]>(() =>
    personas().map((persona) => ({
      id: persona.id,
      title: persona.name,
      description: persona.description,
      tags: [],
      avatarUrl: null,
      createdAt: 0,
      nsfw: false,
      kind: "personas",
    })),
  );

  const sourceItems = createMemo<UserCardItem[]>(() => {
    switch (tab()) {
      case "lorebooks":
        return lorebookItems();
      case "personas":
        return isSelf() ? personaItems() : [];
      case "characters":
      default:
        return characterItems();
    }
  });

  const filtersActive = () =>
    Boolean(search().trim()) || includedTags().length > 0;

  const filteredItems = createMemo(() => {
    const needle = search().trim().toLowerCase();
    const wantedTags = includedTags().map((tag) => tag.trim().toLowerCase());

    const list = sourceItems().filter((item) => {
      if (needle) {
        const haystack = [item.title, item.description, ...item.tags]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(needle)) return false;
      }
      if (
        wantedTags.length > 0 &&
        !wantedTags.every((tag) =>
          item.tags.some((entry) => entry.trim().toLowerCase() === tag),
        )
      ) {
        return false;
      }
      return true;
    });

    if (sort() === "alphabetical") {
      return [...list].sort((a, b) => a.title.localeCompare(b.title));
    }
    return [...list].sort((a, b) => b.createdAt - a.createdAt);
  });

  const pageCount = () =>
    Math.max(1, Math.ceil(filteredItems().length / PAGE_SIZE));
  const currentPage = () => Math.min(page(), pageCount());
  const pagedItems = () =>
    filteredItems().slice(
      (currentPage() - 1) * PAGE_SIZE,
      currentPage() * PAGE_SIZE,
    );

  const clearFilters = () => {
    setSearch("");
    setIncludedTags([]);
  };

  const activeLoading = () =>
    tab() === "personas" ? personasLoading() : contentLoading();

  return (
    <Show
      when={exists() || !auth.isLoading()}
      fallback={<p class="text-muted-foreground py-12 text-center text-sm">Loading…</p>}
    >
      <Show
        when={exists()}
        fallback={
          <NotFoundPanel
            title="User not found"
            description="We couldn't find that profile. The username may have changed or been removed."
            backHref="/users"
            backLabel="Back to Users"
          />
        }
      >
        <div class="w-full space-y-5">
          <header class="space-y-4">
            <Avatar class="size-20 rounded-2xl after:rounded-2xl">
              <Show when={avatarUrl()}>
                {(src) => (
                  <AvatarImage
                    src={src() ?? ""}
                    alt=""
                    class="rounded-2xl"
                  />
                )}
              </Show>
              <AvatarFallback class="rounded-2xl text-2xl">
                {getInitials(displayName())}
              </AvatarFallback>
            </Avatar>

            <div class="space-y-1">
              <p class="text-muted-foreground text-sm">@{username()}</p>

              <div class="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
                <span class="text-muted-foreground">
                  <strong class="text-foreground font-semibold">
                    {followerCount()}
                  </strong>{" "}
                  Followers
                </span>
                <span class="text-muted-foreground">
                  <strong class="text-foreground font-semibold">0</strong>{" "}
                  Following
                </span>

                <Show
                  when={!isSelf()}
                  fallback={
                    <a
                      href="/profile"
                      class={cn(
                        buttonVariants({ variant: "outline", size: "sm" }),
                        "ml-auto",
                      )}
                    >
                      <PencilIcon class="size-4" />
                      Edit profile
                    </a>
                  }
                >
                  <Button
                    variant={following() ? "secondary" : "outline"}
                    size="sm"
                    class="ml-auto"
                    aria-pressed={following() ? "true" : "false"}
                    onClick={() => setFollowing((value) => !value)}
                  >
                    <UserPlusIcon class="size-4" />
                    {following() ? "Following" : "Follow"}
                  </Button>
                </Show>
              </div>

              <h1 class="pt-1 text-2xl font-bold tracking-tight sm:text-3xl">
                {displayName()}'s Profile
              </h1>
            </div>

            <Show when={!isSelf()}>
              <div class="flex flex-wrap items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setReportOpen(true)}
                >
                  <FlagIcon class="size-4" />
                  Report
                </Button>
                <Button
                  variant={blocked() ? "destructive" : "outline"}
                  size="sm"
                  aria-pressed={blocked() ? "true" : "false"}
                  onClick={() => setBlocked((value) => !value)}
                >
                  <CircleXIcon class="size-4" />
                  {blocked() ? "Unblock creator" : "Block this creator"}
                </Button>
              </div>
            </Show>

            <p class="text-sm leading-relaxed">{bio()}</p>

            <Show when={isSelf()}>
              <div class="flex flex-wrap gap-1.5">
                <Badge variant="secondary" class="capitalize">
                  {auth.user()?.plan ?? "free"} plan
                </Badge>
                <Show when={joinedLabel()}>
                  <Badge variant="outline">Joined {joinedLabel()}</Badge>
                </Show>
              </div>

              <dl class="grid grid-cols-3 gap-2">
                <div class="bg-muted/40 rounded-lg border px-2 py-2 text-center">
                  <dt class="text-muted-foreground text-xs">Followed tags</dt>
                  <dd class="text-lg font-semibold tabular-nums">
                    {profilePreferences().followedTags.length}
                  </dd>
                </div>
                <div class="bg-muted/40 rounded-lg border px-2 py-2 text-center">
                  <dt class="text-muted-foreground text-xs">Blocked tags</dt>
                  <dd class="text-lg font-semibold tabular-nums">
                    {profilePreferences().blockedTags.length}
                  </dd>
                </div>
                <div class="bg-muted/40 rounded-lg border px-2 py-2 text-center">
                  <dt class="text-muted-foreground text-xs">Personas</dt>
                  <dd class="text-lg font-semibold tabular-nums">
                    {personas().length}
                  </dd>
                </div>
              </dl>
            </Show>
          </header>

          <div class="space-y-4">
            <div
              role="tablist"
              aria-label="Profile content"
              class="flex items-center gap-1 overflow-x-auto border-b"
            >
              <For each={TABS}>
                {(entry) => {
                  const active = () => tab() === entry.id;
                  return (
                    <button
                      type="button"
                      role="tab"
                      aria-selected={active() ? "true" : "false"}
                      onClick={() => setTab(entry.id)}
                      class={cn(
                        "relative shrink-0 px-3 py-2.5 text-sm font-medium transition-colors focus-visible:ring-ring/50 focus-visible:outline-none focus-visible:ring-2",
                        active()
                          ? "text-primary"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {entry.label}
                      <Show when={active()}>
                        <span
                          aria-hidden="true"
                          class="bg-primary absolute inset-x-2 -bottom-px h-0.5 rounded-full"
                        />
                      </Show>
                    </button>
                  );
                }}
              </For>
            </div>

            <Show
              when={!(tab() === "personas" && !isSelf())}
              fallback={
                <Card>
                  <CardContent class="text-muted-foreground py-8 text-center text-sm">
                    Personas are private to each account.
                  </CardContent>
                </Card>
              }
            >
              <div class="space-y-3">
                <Select
                  value={sort()}
                  onValueChange={(value) => {
                    if (value === "latest" || value === "alphabetical") {
                      setSort(value);
                    }
                  }}
                  items={SORT_ITEMS}
                >
                  <SelectTrigger
                    id="user-profile-sort"
                    class="h-10 w-full justify-between rounded-lg px-3 font-normal data-[size=default]:h-10 sm:w-auto sm:min-w-44"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <For each={SORT_ITEMS}>
                      {(option) => (
                        <SelectItem value={option.value} label={option.label}>
                          {option.label}
                        </SelectItem>
                      )}
                    </For>
                  </SelectContent>
                </Select>

                <SearchField
                  id="user-profile-search"
                  value={search()}
                  onValueChange={setSearch}
                  ariaLabel={`Search ${username()}'s ${tab()}`}
                  placeholder="Search…"
                />

                <TagField
                  id="user-profile-tags"
                  label="Includes Tags"
                  icon={TagIcon}
                  value={includedTags()}
                  onValueChange={setIncludedTags}
                  creatable={false}
                  placeholder="Filter by tags…"
                />
              </div>

              <Show when={contentError() && tab() !== "personas"}>
                {(message) => (
                  <p class="text-destructive text-sm" role="alert">
                    {message()}
                  </p>
                )}
              </Show>

              <Show
                when={!activeLoading()}
                fallback={
                  <p class="text-muted-foreground py-8 text-center text-sm">
                    Loading…
                  </p>
                }
              >
                <div class="flex flex-wrap items-center gap-3">
                  <p class="text-muted-foreground text-sm">
                    {filteredItems().length} result
                    {filteredItems().length === 1 ? "" : "s"}
                  </p>

                  <div class="flex items-center gap-1">
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Previous page"
                      disabled={currentPage() === 1}
                      onClick={() =>
                        setPage(Math.max(1, currentPage() - 1))
                      }
                    >
                      <ChevronRightIcon class="size-4 rotate-180" />
                    </Button>
                    <span class="grid size-7 place-items-center rounded-md border text-sm font-medium tabular-nums">
                      {currentPage()}
                    </span>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Next page"
                      disabled={currentPage() === pageCount()}
                      onClick={() =>
                        setPage(Math.min(pageCount(), currentPage() + 1))
                      }
                    >
                      <ChevronRightIcon class="size-4" />
                    </Button>
                  </div>
                </div>

                <Show
                  when={pagedItems().length > 0}
                  fallback={
                    <Card>
                      <CardContent class="flex flex-col items-center gap-3 py-10 text-center">
                        <span class="bg-muted text-muted-foreground grid size-10 place-items-center rounded-full">
                          <SearchIcon class="size-5" />
                        </span>
                        <div class="space-y-1">
                          <p class="font-medium">
                            {filtersActive()
                              ? "No results found"
                              : tab() === "characters"
                                ? "No characters yet"
                                : tab() === "lorebooks"
                                  ? "No lorebooks yet"
                                  : "No personas yet"}
                          </p>
                          <p class="text-muted-foreground text-sm">
                            {filtersActive()
                              ? "Try a different search or clear the filters."
                              : tab() === "characters"
                                ? "This creator hasn't published any characters yet."
                                : tab() === "lorebooks"
                                  ? "This creator hasn't published any lorebooks yet."
                                  : "Added from your profile page."}
                          </p>
                        </div>
                        <Show when={filtersActive()}>
                          <Button variant="outline" onClick={clearFilters}>
                            Clear filters
                          </Button>
                        </Show>
                      </CardContent>
                    </Card>
                  }
                >
                  <ul class="space-y-3">
                    <For each={pagedItems()}>
                      {(item) => (
                        <li>
                          <UserContentCard item={item} />
                        </li>
                      )}
                    </For>
                  </ul>
                </Show>
              </Show>
            </Show>
          </div>
        </div>
      </Show>

      <ReportDialog
        open={reportOpen()}
        onOpenChange={setReportOpen}
        targetType="user"
        targetId={username()}
        targetName={`@${username()}`}
        targetLabel="user"
      />
    </Show>
  );
}
