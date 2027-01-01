import { useParams } from "@solidjs/router";
import { For, Show, createEffect, createMemo, createSignal } from "solid-js";

import {
  CircleXIcon,
  FlagIcon,
  PencilIcon,
  SearchIcon,
  SlidersIcon,
  TagIcon,
  UserIcon,
  UserPlusIcon,
} from "~/components/icons";
import { ReportDialog } from "~/components/report-dialog";
import { PaginatedList } from "~/components/pagination";
import { CatalogCard } from "~/components/catalog-card";
import { UserHandle } from "~/components/user-handle";
import { NotFoundPanel } from "~/pages/not-found";
import { Badge } from "~/components/ui/badge";
import { Button, buttonVariants } from "~/components/ui/button";
import { Card, CardContent } from "~/components/ui/card";
import { SearchField } from "~/components/search-field";
import { SectionLabel } from "~/components/section-label";
import { SortSelect, type SortDirection } from "~/components/sort-select";
import { TagField } from "~/components/tag-field";
import { isAdminEmail } from "~/lib/admin";
import { useAuth } from "~/lib/auth";
import {
  findCatalogItem,
  getCatalog,
  type CatalogItem,
} from "~/lib/catalog";
import {
  fetchBots,
  fetchFollows,
  fetchLorebooks,
  fetchUser,
  setFollow as setFollowApi,
  type BotSummary,
  type FollowsResponse,
  type LorebookSummary,
  type PublicUser,
} from "~/lib/content";
import { profilePreferences } from "~/lib/profile-preferences";
import { cn } from "~/lib/utils";

type UserTab = "bots" | "lorebooks" | "followers" | "following";
type SortId = "latest" | "alphabetical";

const TABS: readonly { id: UserTab; label: string }[] = [
  { id: "bots", label: "Bots" },
  { id: "lorebooks", label: "Lorebooks" },
  { id: "followers", label: "Followers" },
  { id: "following", label: "Following" },
];

const SORT_ITEMS: { id: SortId; label: string }[] = [
  { id: "latest", label: "Creation Time" },
  { id: "alphabetical", label: "A–Z" },
];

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

export function UserDetailPage() {
  const params = useParams();
  const auth = useAuth();

  const handle = () => (params.user_username ?? "").trim();
  const handleKey = () => handle().toLowerCase();

  const isSelf = () => {
    const username = auth.user()?.username?.toLowerCase();
    return Boolean(username && username === handleKey());
  };
  const isAdmin = () => isAdminEmail(auth.user()?.email);

  const fixture = createMemo(() => findCatalogItem("users", handle()));
  const [profile, setProfile] = createSignal<PublicUser | null>(null);
  const [profileLoading, setProfileLoading] = createSignal(true);
  const exists = () => isSelf() || Boolean(profile()) || Boolean(fixture());
  let profileSeq = 0;

  createEffect(
    () => handleKey(),
    (key) => {
      const seq = ++profileSeq;
      setProfile(null);
      setProfileLoading(true);
      if (!key) {
        setProfileLoading(false);
        return;
      }
      void fetchUser(key)
        .then((user) => {
          if (seq === profileSeq) setProfile(user);
        })
        .catch(() => undefined)
        .finally(() => {
          if (seq === profileSeq) setProfileLoading(false);
        });
    },
  );

  const displayName = () => {
    if (isSelf()) return auth.user()?.displayName || handle();
    return profile()?.displayName ?? fixture()?.title ?? handle();
  };
  const username = () =>
    isSelf()
      ? (auth.user()?.username ?? handle())
      : (profile()?.username ?? handle());
  const profilePlan = () =>
    isSelf() ? (auth.user()?.plan ?? "free") : (profile()?.plan ?? "free");
  const avatarUrl = () => {
    if (isSelf()) return auth.user()?.avatarUrl ?? null;
    return profile()?.avatarUrl ?? null;
  };
  const bio = () => {
    if (isSelf()) {
      return profilePreferences().bio || "This is your public profile.";
    }
    return fixture()?.description ?? "";
  };
  const joinedLabel = () => {
    const raw = isSelf() ? auth.user()?.joinedAt : profile()?.createdAt;
    if (!raw) return "";
    const date = new Date(raw);
    if (Number.isNaN(date.getTime())) return "";
    return date.toLocaleDateString(undefined, {
      month: "short",
      year: "numeric",
    });
  };

  const [tab, setTab] = createSignal<UserTab>("bots");
  const [search, setSearch] = createSignal("");
  const [includedTags, setIncludedTags] = createSignal<string[]>([]);
  const [sort, setSort] = createSignal<SortId>("latest");
  const [direction, setDirection] = createSignal<SortDirection>("desc");
  const [page, setPage] = createSignal(1);

  const [following, setFollowing] = createSignal(false);
  const [blocked, setBlocked] = createSignal(false);
  const [reportOpen, setReportOpen] = createSignal(false);
  const [followsData, setFollowsData] = createSignal<FollowsResponse | null>(
    null,
  );
  let followsSeq = 0;

  const loadFollows = async (key: string) => {
    const seq = ++followsSeq;
    try {
      const data = await fetchFollows(key);
      if (seq !== followsSeq) return;
      setFollowsData(data);
      setFollowing(data.isFollowing);
    } catch {
      if (seq === followsSeq) setFollowsData(null);
    }
  };

  createEffect(
    () => handleKey(),
    (key) => {
      if (key) void loadFollows(key);
    },
  );

  const publicUserToItem = (user: PublicUser): CatalogItem => ({
    id: user.username,
    title: user.displayName,
    description: "",
    byline: `@${user.username}`,
    authorPlan: user.plan,
    tags: [],
    languages: [],
    meta: "",
    avatarUrl: user.avatarUrl,
  });

  const directory = () =>
    getCatalog("users").filter(
      (user) => user.id.toLowerCase() !== handleKey(),
    );
  const fallbackFollowers = () => directory().slice(0, 3);
  const fallbackFollowing = () => directory().slice(1, 4);
  const viewerCard = (): CatalogItem | null => {
    if (!following()) return null;
    const user = auth.user();
    if (!user) return null;
    const name = user.username || "you";
    return {
      id: name,
      title: user.displayName || name,
      description: "",
      byline: `@${name}`,
      authorPlan: user.plan,
      tags: [],
      languages: [],
      meta: "",
      avatarUrl: user.avatarUrl ?? null,
    };
  };
  const followerItems = () => {
    const data = followsData();
    if (data) return data.followers.map(publicUserToItem);
    const viewer = viewerCard();
    return viewer ? [viewer, ...fallbackFollowers()] : fallbackFollowers();
  };
  const peopleFollowing = () => {
    const data = followsData();
    return data ? data.following.map(publicUserToItem) : fallbackFollowing();
  };
  const followerCount = () =>
    followsData()?.followerCount ?? followerItems().length;
  const followingCount = () =>
    followsData()?.followingCount ?? peopleFollowing().length;

  const toggleFollow = () => {
    if (isSelf()) return;
    const next = !following();
    if (!profile()) {
      setFollowing(next);
      return;
    }
    setFollowing(next);
    void setFollowApi(username(), next)
      .then(() => loadFollows(handleKey()))
      .catch(() => setFollowing(!next));
  };

  const [botList, setBotList] = createSignal<BotSummary[]>([]);
  const [lorebookList, setLorebookList] = createSignal<LorebookSummary[]>([]);
  const [contentLoading, setContentLoading] = createSignal(true);
  const [contentError, setContentError] = createSignal<string | null>(null);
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

  // Any change to the tab or a filter starts again from page one.
  createEffect(
    () =>
      [tab(), search(), includedTags().join(","), sort(), direction()] as const,
    () => {
      setPage(1);
    },
  );

  const botItems = createMemo<CatalogItem[]>(() =>
    botList().map((bot) => ({
      id: bot.slug,
      title: bot.name,
      description: bot.tagline || bot.description,
      byline: bot.byline,
      tags: bot.tags,
      languages: bot.languages,
      avatarUrl: bot.avatarUrl,
      createdAt: Number(bot.createdAt),
      nsfw: bot.nsfw,
      meta: sinceLabel(Number(bot.createdAt)),
      stats: {
        totalTokens: bot.totalTokens ?? 0,
        likes: bot.likes ?? 0,
        dislikes: bot.dislikes ?? 0,
        favorites: bot.favorites ?? 0,
      },
    })),
  );

  const lorebookItems = createMemo<CatalogItem[]>(() =>
    lorebookList().map((book) => ({
      id: book.slug,
      title: book.name,
      description: book.summary,
      byline: book.byline,
      tags: book.tags,
      languages: book.languages,
      avatarUrl: book.avatarUrl,
      createdAt: Number(book.createdAt),
      nsfw: book.nsfw,
      meta: sinceLabel(Number(book.createdAt)),
      stats: {
        totalTokens: book.totalTokens ?? 0,
        entries: book.entryCount,
        likes: book.likes ?? 0,
        dislikes: book.dislikes ?? 0,
        favorites: book.favorites ?? 0,
      },
    })),
  );

  const sourceItems = createMemo<CatalogItem[]>(() => {
    if (tab() === "lorebooks") return lorebookItems();
    return botItems();
  });

  const isPeopleTab = () => tab() === "followers" || tab() === "following";

  const peopleItems = createMemo<CatalogItem[]>(() => {
    const base = tab() === "followers" ? followerItems() : peopleFollowing();
    const needle = search().trim().toLowerCase();
    if (!needle) return base;
    return base.filter((user) =>
      `${user.title} ${user.byline} ${user.id}`.toLowerCase().includes(needle),
    );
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

    const sorted =
      sort() === "alphabetical"
        ? [...list].sort((a, b) => a.title.localeCompare(b.title))
        : [...list].sort(
            (a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0),
          );
    return direction() === "desc" ? sorted.reverse() : sorted;
  });

  const filterCount = () =>
    (search().trim() ? 1 : 0) +
    (isPeopleTab() ? 0 : includedTags().length);

  const clearFilters = () => {
    setSearch("");
    setIncludedTags([]);
  };

  const activeLoading = () => contentLoading();

  return (
    <Show
      when={exists() || (!auth.isLoading() && !profileLoading())}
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
          <header class="grid grid-cols-1 items-start gap-5 md:grid-cols-[minmax(0,clamp(180px,26vw,480px))_minmax(0,1fr)]">
            <div class="flex w-full flex-col gap-2">
              <div class="border-border bg-muted relative aspect-square overflow-hidden rounded-xl border">
                <Show
                  when={avatarUrl()}
                  fallback={
                    <div class="text-muted-foreground grid size-full place-items-center">
                      <UserIcon class="size-12" />
                    </div>
                  }
                >
                  {(src) => (
                    <img
                      src={src() ?? ""}
                      alt=""
                      class="size-full object-cover"
                    />
                  )}
                </Show>
              </div>

              <Show
                when={!isSelf()}
                fallback={
                  <a
                    href="/profile"
                    class={cn(buttonVariants(), "w-full")}
                  >
                    <PencilIcon class="size-4" />
                    Edit profile
                  </a>
                }
              >
                <Button
                  variant={following() ? "secondary" : "default"}
                  class="w-full"
                  aria-pressed={following() ? "true" : "false"}
                  onClick={toggleFollow}
                >
                  <UserPlusIcon class="size-4" />
                  {following() ? "Following" : "Follow"}
                </Button>
              </Show>

              <Show when={isAdmin()}>
                <a
                  href={`/admin/users/${encodeURIComponent(username())}`}
                  class={cn(buttonVariants({ variant: "outline" }), "w-full")}
                >
                  <SlidersIcon class="size-4" />
                  Admin
                </a>
              </Show>

              <Show when={!isSelf()}>
                <div class="flex gap-2">
                  <Button
                    variant="secondary"
                    class="min-w-0 flex-1 px-2"
                    onClick={() => setReportOpen(true)}
                  >
                    <FlagIcon class="size-4" />
                    Report
                  </Button>
                  <Button
                    variant={blocked() ? "destructive" : "secondary"}
                    class="min-w-0 flex-1 px-2"
                    aria-pressed={blocked() ? "true" : "false"}
                    onClick={() => setBlocked((value) => !value)}
                  >
                    <CircleXIcon class="size-4" />
                    {blocked() ? "Unblock" : "Block"}
                  </Button>
                </div>
              </Show>
            </div>

            <div class="min-w-0 flex-1 space-y-3">
              <div class="space-y-1">
                <h1 class="text-2xl font-bold tracking-tight sm:text-3xl">
                  {displayName()}
                </h1>
                <UserHandle
                  username={username()}
                  plan={profilePlan()}
                  class="text-primary text-base font-semibold"
                />
              </div>

              <Show when={bio()}>
                <p class="text-sm leading-relaxed whitespace-pre-line">
                  {bio()}
                </p>
              </Show>

              <div class="flex flex-wrap items-center gap-2 text-sm">
                <button
                  type="button"
                  onClick={() => setTab("followers")}
                  class="hover:bg-muted inline-flex items-baseline gap-1.5 rounded-lg border px-3 py-1.5 transition-colors"
                >
                  <strong class="font-semibold tabular-nums">
                    {followerCount()}
                  </strong>
                  <span class="text-muted-foreground">Followers</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTab("following")}
                  class="hover:bg-muted inline-flex items-baseline gap-1.5 rounded-lg border px-3 py-1.5 transition-colors"
                >
                  <strong class="font-semibold tabular-nums">
                    {followingCount()}
                  </strong>
                  <span class="text-muted-foreground">Following</span>
                </button>
              </div>

              <Show when={isSelf()}>
                <div class="flex flex-wrap gap-1.5">
                  <Badge variant="secondary" class="capitalize">
                    {auth.user()?.plan ?? "free"} plan
                  </Badge>
                  <Show when={joinedLabel()}>
                    <Badge variant="outline">Joined {joinedLabel()}</Badge>
                  </Show>
                </div>
              </Show>
            </div>
          </header>

          <div class="space-y-4">
            <div
              role="tablist"
              aria-label="Profile content"
              class="flex items-center gap-1 overflow-x-auto overflow-y-hidden border-b"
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
                          class="bg-primary absolute inset-x-2 bottom-0 h-0.5 rounded-full"
                        />
                      </Show>
                    </button>
                  );
                }}
              </For>
            </div>

            <div class="space-y-3">
              <SectionLabel title="Search">
                <span class="text-muted-foreground text-sm">
                  {filterCount()} filter{filterCount() === 1 ? "" : "s"}
                </span>
              </SectionLabel>

              <div class="flex flex-col gap-2 sm:flex-row sm:items-center">
                <div class="min-w-0 flex-1">
                  <SearchField
                    id="user-profile-search"
                    value={search()}
                    onValueChange={setSearch}
                    ariaLabel={`Search ${username()}'s ${tab()}`}
                    placeholder="Search…"
                  />
                </div>

                <Show when={!isPeopleTab()}>
                  <div class="w-full sm:w-auto sm:shrink-0">
                    <SortSelect
                      options={SORT_ITEMS}
                      value={sort()}
                      onChange={(id) => {
                        if (id === "latest" || id === "alphabetical") {
                          setSort(id);
                          setDirection(id === "alphabetical" ? "asc" : "desc");
                        }
                      }}
                      direction={direction()}
                      onDirectionChange={setDirection}
                    />
                  </div>
                </Show>
              </div>

              <Show when={!isPeopleTab()}>
                <TagField
                  id="user-profile-tags"
                  label="Includes Tags"
                  icon={TagIcon}
                  value={includedTags()}
                  onValueChange={setIncludedTags}
                  creatable={false}
                  placeholder="Filter by tags…"
                />
              </Show>
            </div>

            <Show when={contentError()}>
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
              <Show
                when={isPeopleTab()}
                fallback={
                  <>
                    <p class="text-muted-foreground text-sm">
                      {filteredItems().length} result
                      {filteredItems().length === 1 ? "" : "s"}
                    </p>

                    <PaginatedList
                      items={filteredItems()}
                      page={page()}
                      onPageChange={setPage}
                      empty={
                        <Card>
                          <CardContent class="flex flex-col items-center gap-3 py-10 text-center">
                            <span class="bg-muted text-muted-foreground grid size-10 place-items-center rounded-full">
                              <SearchIcon class="size-5" />
                            </span>
                            <div class="space-y-1">
                              <p class="font-medium">
                                {filtersActive()
                                  ? "No results found"
                                  : tab() === "bots"
                                    ? "No bots yet"
                                    : "No lorebooks yet"}
                              </p>
                              <p class="text-muted-foreground text-sm">
                                {filtersActive()
                                  ? "Try a different search or clear the filters."
                                  : tab() === "bots"
                                    ? "This creator hasn't published any bots yet."
                                    : "This creator hasn't published any lorebooks yet."}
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
                      {(pagedItems) => (
                        <div class="card-grid">
                          <For each={pagedItems}>
                            {(item) => (
                              <CatalogCard
                                item={item}
                                kind={
                                  tab() === "lorebooks" ? "lorebooks" : "bots"
                                }
                              />
                            )}
                          </For>
                        </div>
                      )}
                    </PaginatedList>
                  </>
                }
              >
                <p class="text-muted-foreground text-sm">
                  {peopleItems().length}{" "}
                  {tab() === "followers" ? "follower" : "following"}
                  {peopleItems().length === 1 ? "" : "s"}
                </p>

                <PaginatedList
                  items={peopleItems()}
                  page={page()}
                  onPageChange={setPage}
                  empty={
                    <Card>
                      <CardContent class="flex flex-col items-center gap-3 py-10 text-center">
                        <span class="bg-muted text-muted-foreground grid size-10 place-items-center rounded-full">
                          <SearchIcon class="size-5" />
                        </span>
                        <div class="space-y-1">
                          <p class="font-medium">
                            {search().trim()
                              ? "No results found"
                              : tab() === "followers"
                                ? "No followers yet"
                                : "Not following anyone yet"}
                          </p>
                          <p class="text-muted-foreground text-sm">
                            {search().trim()
                              ? "Try a different search."
                              : tab() === "followers"
                                ? "No one follows this creator yet."
                                : "This creator isn't following anyone yet."}
                          </p>
                        </div>
                      </CardContent>
                    </Card>
                  }
                >
                  {(people) => (
                    <div class="card-grid">
                      <For each={people}>
                        {(person) => (
                          <CatalogCard item={person} kind="users" />
                        )}
                      </For>
                    </div>
                  )}
                </PaginatedList>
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
