import { useNavigate } from "@solidjs/router";
import { For, Show, createEffect, createSignal, onSettled } from "solid-js";
import { type JSX } from "@solidjs/web";

import {
  BookIcon,
  BotIcon,
  CopyIcon,
  DownloadIcon,
  GlobeIcon,
  HeartIcon,
  InboxIcon,
  LayersIcon,
  LockIcon,
  MessageIcon,
  MoreHorizontalIcon,
  PencilIcon,
  StarIcon,
  TagIcon,
  UnlinkIcon,
  type IconProps,
} from "~/components/icons";
import { Avatar, AvatarFallback, AvatarImage } from "~/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { getInitials } from "~/components/layout/app-shell";
import { StatTooltip } from "~/components/stat-tooltip";
import { UserHandle } from "~/components/user-handle";
import { useAuth } from "~/lib/auth";
import type { CatalogItem, CatalogKind } from "~/lib/catalog";
import { copyText } from "~/lib/clipboard";
import {
  downloadBotRecord,
  downloadLorebookRecord,
} from "~/lib/content-export";
import {
  fetchBot,
  fetchLorebook,
  openSession,
  type EngagementTargetType,
} from "~/lib/content";
import {
  ensureFavoritesLoaded,
  isFavorited,
  setFavorite,
} from "~/lib/favorites";
import { profilePreferences } from "~/lib/profile-preferences";
import { shouldBlurNsfw } from "~/lib/profile-preferences";
import { cn } from "~/lib/utils";

const DETAIL_BASE: Record<CatalogKind, string> = {
  bots: "/bots",
  lorebooks: "/lorebooks",
  users: "/users",
  tags: "/tags",
};

const KIND_ICON: Record<CatalogKind, (props: IconProps) => JSX.Element> = {
  bots: BotIcon,
  lorebooks: BookIcon,
  users: BookIcon,
  tags: TagIcon,
};

export interface CatalogCardProps {
  item: CatalogItem;
  kind: CatalogKind;
  /** Link to the item's edit page, shown for the owner's library cards. */
  editHref?: string;
}

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;
const MONTH = 30 * DAY;
const YEAR = 365 * DAY;

/** Compact number: 768, 1.7k, 2.3m. */
function compactCount(value: number): string {
  if (value >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(1).replace(/\.0$/, "")}m`;
  }
  if (value >= 1_000) {
    return `${(value / 1_000).toFixed(1).replace(/\.0$/, "")}k`;
  }
  return String(value);
}

/** Compact age like "11mo" or "1y" for the creator line. */
function compactAge(timestamp?: number): string | undefined {
  if (!timestamp) return undefined;
  const elapsed = Math.max(0, Date.now() - timestamp);
  if (elapsed < HOUR) return `${Math.max(1, Math.floor(elapsed / MINUTE))}m`;
  if (elapsed < DAY) return `${Math.floor(elapsed / HOUR)}h`;
  if (elapsed < WEEK) return `${Math.floor(elapsed / DAY)}d`;
  if (elapsed < MONTH) return `${Math.floor(elapsed / WEEK)}w`;
  if (elapsed < YEAR) return `${Math.floor(elapsed / MONTH)}mo`;
  return `${Math.floor(elapsed / YEAR)}y`;
}

function cardShellClass(): string {
  return "flex h-full flex-col overflow-hidden rounded-xl bg-card text-sm text-card-foreground ring-1 ring-foreground/10 transition-shadow group-hover:shadow-md group-focus-visible:ring-2 group-focus-visible:ring-ring/50";
}

/** Visibility marker shown before a bot or lorebook card's name. */
function VisibilityIcon(props: { visibility?: string }) {
  const kind = () => props.visibility ?? "public";
  const label = () =>
    kind() === "private"
      ? "Private — only you"
      : kind() === "unlisted"
        ? "Unlisted — only people with the link"
        : "Public — listed in the catalog";
  return (
    <StatTooltip
      label={label()}
      ariaLabel={label()}
      class="text-muted-foreground size-4 shrink-0 justify-center"
    >
      <Show
        when={kind() === "private"}
        fallback={
          <Show
            when={kind() === "unlisted"}
            fallback={<GlobeIcon class="size-3.5" />}
          >
            <UnlinkIcon class="size-3.5" />
          </Show>
        }
      >
        <LockIcon class="size-3.5" />
      </Show>
    </StatTooltip>
  );
}

/**
 * One-line tag list. Tags that don't fit collapse into a `+N` tag that opens
 * a menu with the hidden ones.
 */
function TagOverflow(props: { tags: string[] }) {
  const navigate = useNavigate();
  const [fitCount, setFitCount] = createSignal(props.tags.length);
  let rowEl: HTMLDivElement | undefined;
  let measureEl: HTMLDivElement | undefined;

  const computeFit = () => {
    if (!rowEl || !measureEl) return;
    const tags = props.tags;
    const items = Array.from(
      measureEl.querySelectorAll<HTMLElement>("[data-tag-measure]"),
    );
    if (items.length !== tags.length) return;

    const gap = 6;
    const plusWidth = 36;
    const available = rowEl.clientWidth;
    const widths = items.map((item) => item.offsetWidth);
    const total =
      widths.reduce((sum, width) => sum + width, 0) +
      gap * Math.max(0, widths.length - 1);
    if (total <= available) {
      setFitCount(tags.length);
      return;
    }

    const limit = available - plusWidth - gap;
    let used = 0;
    let count = 0;
    for (let index = 0; index < widths.length; index += 1) {
      const next = used + (count > 0 ? gap : 0) + widths[index];
      if (next > limit) break;
      used = next;
      count += 1;
    }
    setFitCount(count);
  };

  onSettled(() => {
    const observer = new ResizeObserver(() => computeFit());
    if (rowEl) observer.observe(rowEl);
    window.requestAnimationFrame(computeFit);
    return () => observer.disconnect();
  });

  createEffect(
    () => props.tags.join("\u0000"),
    () => {
      window.requestAnimationFrame(computeFit);
    },
  );

  const hiddenCount = () => props.tags.length - fitCount();

  return (
    <div
      ref={rowEl}
      class="relative flex items-center gap-1.5 overflow-hidden text-xs whitespace-nowrap"
    >
      <For each={props.tags.slice(0, fitCount())}>
        {(tag) => (
          <button
            type="button"
            class="bg-muted text-muted-foreground hover:bg-muted/80 hover:text-foreground inline-flex cursor-pointer items-center rounded-full px-2 py-0.5 text-[11px] leading-none whitespace-nowrap transition-colors"
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              navigate(`/tags/${encodeURIComponent(tag)}`);
            }}
          >
            {tag}
          </button>
        )}
      </For>

      <Show when={hiddenCount() > 0}>
        <span
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
          }}
        >
          <DropdownMenu
            onAction={(value) => {
              navigate(`/tags/${encodeURIComponent(String(value))}`);
            }}
          >
            <DropdownMenuTrigger
              render={(partProps) => (
                <button
                  {...partProps}
                  type="button"
                  class="bg-primary/15 text-primary hover:bg-primary/25 inline-flex items-center rounded-full px-2 py-0.5 text-[11px] leading-none font-medium"
                  aria-label={`Show ${hiddenCount()} more tags`}
                >
                  +{hiddenCount()}
                </button>
              )}
            />
            <DropdownMenuContent align="end">
              <For each={props.tags.slice(fitCount())}>
                {(tag) => (
                  <DropdownMenuItem value={tag}>{tag}</DropdownMenuItem>
                )}
              </For>
            </DropdownMenuContent>
          </DropdownMenu>
        </span>
      </Show>

      <div
        ref={measureEl}
        aria-hidden="true"
        class="pointer-events-none invisible absolute top-0 left-0 flex h-0 items-center gap-1.5 overflow-hidden"
      >
        <For each={props.tags}>
          {(tag) => (
            <span
              data-tag-measure
              class="inline-flex items-center rounded-full px-2 py-0.5 text-[11px] leading-none whitespace-nowrap"
            >
              {tag}
            </span>
          )}
        </For>
      </div>
    </div>
  );
}

/** Card linking to a catalog item's detail page. */
export function CatalogCard(props: CatalogCardProps) {
  const navigate = useNavigate();
  const copyId = async () => {
    try {
      await copyText(props.item.id);
    } catch {
      // Clipboard access can be blocked; nothing to update.
    }
  };
  const auth = useAuth();
  const targetType = (): EngagementTargetType =>
    props.kind === "lorebooks" ? "lorebook" : "bot";
  const favorited = () => isFavorited(targetType(), props.item.id);
  const [actionBusy, setActionBusy] = createSignal(false);
  onSettled(() => {
    void ensureFavoritesLoaded();
  });
  const startSession = async () => {
    if (actionBusy()) return;
    if (!auth.isAuthenticated()) {
      navigate("/login");
      return;
    }
    setActionBusy(true);
    try {
      const { session } = await openSession(
        props.item.id,
        profilePreferences().preferredLanguage || undefined,
      );
      navigate(`/sessions/${encodeURIComponent(session.id)}`);
    } catch {
      // Session creation can fail for private or removed bots; stay put.
    } finally {
      setActionBusy(false);
    }
  };
  const toggleFavorite = async () => {
    if (!auth.isAuthenticated()) {
      navigate("/login");
      return;
    }
    try {
      await setFavorite(targetType(), props.item.id, !favorited());
    } catch {
      // Leave the cached state untouched when the request fails.
    }
  };
  const download = async () => {
    try {
      if (props.kind === "bots") {
        downloadBotRecord(await fetchBot(props.item.id));
      } else if (props.kind === "lorebooks") {
        downloadLorebookRecord(await fetchLorebook(props.item.id));
      }
    } catch {
      // Download failures leave the browser without a file.
    }
  };
  const runMenuAction = (value: unknown) => {
    if (value === "edit" && props.editHref) navigate(props.editHref);
    else if (value === "new-session") void startSession();
    else if (value === "copy-id") void copyId();
    else if (value === "favorite") void toggleFavorite();
    else if (value === "download") void download();
  };
  const href = () =>
    `${DETAIL_BASE[props.kind]}/${encodeURIComponent(props.item.id)}`;
  const authorHref = () => {
    const byline = props.item.byline.trim();
    if (!byline.startsWith("@") || byline === "@Anonymous") return undefined;
    const handle = byline.slice(1).trim();
    return handle ? `/users/${encodeURIComponent(handle)}` : undefined;
  };
  const authorHandle = () => {
    const byline = props.item.byline.trim();
    if (!byline.startsWith("@") || byline === "@Anonymous") return undefined;
    return byline.slice(1).trim() || undefined;
  };
  const bylineContent = (nameClass?: string) => {
    const handle = authorHandle();
    if (handle) {
      return (
        <UserHandle
          username={handle}
          plan={props.item.authorPlan}
          nameClass={nameClass}
        />
      );
    }
    return <span class={nameClass}>{props.item.byline}</span>;
  };

  if (props.kind === "users") {
    return (
      <a href={href()} class="group block h-full focus-visible:outline-none">
        <div
          class={cn(
            "flex items-center gap-3 rounded-xl bg-card p-3 text-sm text-card-foreground ring-1 ring-foreground/10 transition-shadow group-hover:shadow-md group-focus-visible:ring-2 group-focus-visible:ring-ring/50",
          )}
        >
          <Avatar class="size-12 shrink-0">
            <Show when={props.item.avatarUrl}>
              {(src) => <AvatarImage src={src()} alt="" />}
            </Show>
            <AvatarFallback>{getInitials(props.item.title)}</AvatarFallback>
          </Avatar>
          <div class="min-w-0 flex-1">
            <p class="truncate font-semibold transition-colors group-hover:text-primary">
              {props.item.title}
            </p>
            <div class="text-muted-foreground truncate text-sm">
              {bylineContent()}
            </div>
          </div>
        </div>
      </a>
    );
  }

  if (props.kind === "tags") {
    return (
      <a href={href()} class="group block h-full focus-visible:outline-none">
        <div class="flex items-center gap-3 rounded-xl bg-card p-3 text-sm text-card-foreground ring-1 ring-foreground/10 transition-shadow group-hover:shadow-md group-focus-visible:ring-2 group-focus-visible:ring-ring/50">
          <span class="bg-muted text-muted-foreground grid size-10 shrink-0 place-items-center rounded-lg">
            <TagIcon class="size-4" />
          </span>
          <span class="min-w-0 flex-1 truncate font-semibold transition-colors group-hover:text-primary">
            {props.item.title}
          </span>
          <span class="text-muted-foreground shrink-0 text-xs tabular-nums whitespace-nowrap">
            {props.item.meta}
          </span>
        </div>
      </a>
    );
  }

  const KindIcon = KIND_ICON[props.kind];
  const stats = () => props.item.stats ?? {};
  const age = () => compactAge(props.item.createdAt);
  const score = () => (stats().likes ?? 0) - (stats().dislikes ?? 0);
  const formatScore = (value: number) =>
    value < 0 ? `-${compactCount(Math.abs(value))}` : compactCount(value);

  return (
    <a href={href()} class="group block h-full focus-visible:outline-none">
      <article class={cardShellClass()}>
        <div class="bg-muted/60 border-border flex items-center justify-between gap-2 border-b px-3 py-2">
          <div class="flex min-w-0 items-center gap-1.5">
            <VisibilityIcon visibility={props.item.visibility} />
            <h3 class="min-w-0 truncate text-sm font-semibold transition-colors group-hover:text-primary">
              {props.item.title}
            </h3>
          </div>
          <span class="text-muted-foreground inline-flex shrink-0 items-center gap-2 text-xs tabular-nums">
            <Show when={props.kind === "bots"}>
              <StatTooltip label="Sessions" class="tabular-nums">
                <MessageIcon class="size-3.5" />
                {compactCount(stats().sessions ?? 0)}
              </StatTooltip>
              <StatTooltip label="Messages received" class="tabular-nums">
                <InboxIcon class="size-3.5" />
                {compactCount(stats().messagesReceived ?? 0)}
              </StatTooltip>
            </Show>
            <Show when={props.kind === "lorebooks"}>
              <StatTooltip label="Entries" class="tabular-nums">
                <BookIcon class="size-3.5" />
                {compactCount(stats().entries ?? 0)}
              </StatTooltip>
            </Show>
          </span>
        </div>

        <div class="grid min-h-0 flex-1 grid-cols-[42%_minmax(0,1fr)]">
          <div class="flex min-w-0 flex-col self-start">
            <div class="bg-muted relative aspect-square w-full overflow-hidden">
              <Show
                when={props.item.avatarUrl}
                fallback={
                  <div class="text-muted-foreground grid size-full place-items-center">
                    <KindIcon class="size-10" />
                  </div>
                }
              >
                {(src) => (
                  <img
                    src={src()}
                    alt=""
                    loading="lazy"
                    class={cn(
                      "size-full object-cover",
                      shouldBlurNsfw(props.item.nsfw) && "blur-lg",
                    )}
                  />
                )}
              </Show>
            </div>

            <div class="bg-muted/60 text-foreground flex items-center justify-around gap-2 px-2 py-1 text-xs font-medium">
              <StatTooltip label="Likes minus dislikes" class="tabular-nums">
                <HeartIcon class="size-3.5" />
                {formatScore(score())}
              </StatTooltip>
              <StatTooltip label="Favorites" class="tabular-nums">
                <StarIcon class="size-3.5" />
                {compactCount(stats().favorites ?? 0)}
              </StatTooltip>
              <StatTooltip label="Total tokens" class="tabular-nums">
                <LayersIcon class="size-3.5" />
                {compactCount(stats().totalTokens ?? 0)}
              </StatTooltip>
            </div>
          </div>

          <div class="relative min-w-0 overflow-hidden">
            <div class="absolute inset-0 flex flex-col gap-2 overflow-hidden p-3">
              <p class="text-muted-foreground line-clamp-4 min-h-0 flex-1 overflow-hidden text-sm leading-relaxed">
                {props.item.description}
              </p>

            <Show when={props.item.tags.length > 0}>
              <TagOverflow tags={props.item.tags} />
            </Show>

            <div class="mt-auto flex items-center gap-2 pt-1 text-xs">
              <Show
                when={authorHref()}
                fallback={
                  <span class="text-primary min-w-0 truncate font-medium">
                    {bylineContent("font-medium")}
                  </span>
                }
              >
                {(target) => (
                  <button
                    type="button"
                    class="text-primary min-w-0 cursor-pointer truncate font-medium hover:underline"
                    onClick={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      navigate(target());
                    }}
                  >
                    {bylineContent("font-medium")}
                  </button>
                )}
              </Show>
              <Show when={age() ?? props.item.meta}>
                {(label) => (
                  <span class="text-muted-foreground shrink-0 tabular-nums">
                    {label()}
                  </span>
                )}
              </Show>
              <span
                class="ml-auto shrink-0"
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                }}
                onPointerDown={(event) => event.stopPropagation()}
              >
                <DropdownMenu onAction={runMenuAction}>
                  <DropdownMenuTrigger
                    render={(partProps) => (
                      <button
                        {...partProps}
                        type="button"
                        class="text-muted-foreground hover:text-foreground grid size-6 cursor-pointer place-items-center rounded-md transition-colors"
                        aria-label="More actions"
                        title="More actions"
                      >
                        <MoreHorizontalIcon class="size-4" />
                      </button>
                    )}
                  />
                  <DropdownMenuContent align="end">
                    <Show when={props.editHref}>
                      <DropdownMenuItem value="edit">
                        <PencilIcon class="size-4" />
                        Edit
                      </DropdownMenuItem>
                    </Show>
                    <Show when={props.kind === "bots"}>
                      <DropdownMenuItem value="new-session">
                        <MessageIcon class="size-4" />
                        New session
                      </DropdownMenuItem>
                    </Show>
                    <DropdownMenuItem value="copy-id">
                      <CopyIcon class="size-4" />
                      Copy ID
                    </DropdownMenuItem>
                    <DropdownMenuItem value="favorite">
                      <HeartIcon
                        class={cn("size-4", favorited() && "fill-current")}
                      />
                      {favorited() ? "Remove favorite" : "Favorite"}
                    </DropdownMenuItem>
                    <DropdownMenuItem value="download">
                      <DownloadIcon class="size-4" />
                      Download
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </span>
            </div>
            </div>
          </div>
        </div>
      </article>
    </a>
  );
}
