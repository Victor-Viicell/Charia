import { For, Show, createEffect, createSignal, onCleanup, onSettled } from "solid-js";
import { type JSX } from "@solidjs/web";

import { CatalogCard } from "~/components/catalog-card";
import {
  BookIcon,
  BotIcon,
  CheckIcon,
  ChevronRightIcon,
  CopyIcon,
  DownloadIcon,
  FlagIcon,
  HeartIcon,
  LanguagesIcon,
  MessageIcon,
  MoreHorizontalIcon,
  SparklesIcon,
  TagIcon,
  ThumbsDownIcon,
  ThumbsUpIcon,
} from "~/components/icons";
import { Badge } from "~/components/ui/badge";
import { Button, buttonVariants } from "~/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import type { CatalogItem } from "~/lib/catalog";
import { cn } from "~/lib/utils";

export interface DefinitionBlock {
  label: string;
  value: string;
  meta?: string;
}

/** Collapsed-by-default definition rows shown inside the definitions panel. */
export function DefinitionList(props: {
  blocks: DefinitionBlock[];
  empty?: string;
}) {
  return (
    <Show
      when={props.blocks.length > 0}
      fallback={
        <p class="text-muted-foreground">{props.empty ?? "No definitions yet."}</p>
      }
    >
      <div class="border-border overflow-hidden rounded-lg border">
        <For each={props.blocks}>
          {(block, index) => (
            <section
              class={cn(
                "border-border",
                index() > 0 && "border-t",
              )}
            >
              <div class="bg-muted/50 border-border flex flex-wrap items-baseline gap-2 border-b px-4 py-3">
                <p class="text-muted-foreground text-sm font-medium">
                  {block.label}
                </p>
                <Show when={block.meta}>
                  <span class="text-muted-foreground text-xs">{block.meta}</span>
                </Show>
              </div>
              <p class="px-4 py-3 leading-relaxed whitespace-pre-line">
                {block.value}
              </p>
            </section>
          )}
        </For>
      </div>
    </Show>
  );
}

export interface ContentDetailProps {
  kind: "bots" | "lorebooks";
  title: string;
  tagline: string;
  description: string;
  creatorNote: string;
  avatarUrl: string | null;
  tags: string[];
  languages: string[];
  visibility: string;
  nsfw: boolean;
  byline: string;
  ownerUsername: string | null;
  createdAt: number | null;
  updatedAt: number | null;
  actionHref: string;
  actionLabel: string;
  onDownload?: () => void;
  definitions: JSX.Element;
  totalTokens: number;
  permanentTokens: number;
  related: CatalogItem[];
}

function formatDate(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString(undefined, {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

function formatDateTime(timestamp: number): string {
  return new Date(timestamp).toLocaleString(undefined, {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

async function copyText(text: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.appendChild(area);
  area.select();
  document.execCommand("copy");
  document.body.removeChild(area);
}

function ExpandableDescription(props: { text: string }) {
  const LIMIT = 420;
  const [expanded, setExpanded] = createSignal(false);
  const long = () => props.text.length > LIMIT;

  return (
    <div class="space-y-2">
      <p
        class={cn(
          "text-sm leading-relaxed whitespace-pre-line",
          !expanded() && long() && "line-clamp-4",
        )}
      >
        {props.text}
      </p>
      <Show when={long()}>
        <div class="flex items-center gap-3">
          <span class="bg-border h-px flex-1" />
          <button
            type="button"
            onClick={() => setExpanded((value) => !value)}
            class="text-muted-foreground hover:text-foreground text-xs font-medium transition-colors"
          >
            {expanded() ? "Show Less" : "Show More"}
          </button>
          <span class="bg-border h-px flex-1" />
        </div>
      </Show>
    </div>
  );
}

function DetailSection(props: {
  title: JSX.Element;
  children?: JSX.Element;
}) {
  return (
    <details class="group border-border border-b last:border-b-0">
      <summary class="hover:bg-muted/60 bg-muted/40 group-open:bg-muted/50 flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm font-medium transition-colors select-none [&::-webkit-details-marker]:hidden">
        <ChevronRightIcon class="text-muted-foreground size-4 shrink-0 transition-transform duration-200 group-open:rotate-90" />
        <span class="min-w-0 flex-1">{props.title}</span>
      </summary>
      <div class="border-border border-t px-4 py-3 text-sm">{props.children}</div>
    </details>
  );
}

/** Shared detail layout for bots and lorebooks. */
interface BottomAction {
  key: string;
  label: string;
  icon: JSX.Element;
  variant?: "outline" | "secondary" | "destructive";
  onClick?: () => void;
}

/** Shared detail layout for bots and lorebooks. */
export function ContentDetail(props: ContentDetailProps) {
  const [favorited, setFavorited] = createSignal(false);
  const [liked, setLiked] = createSignal(false);
  const [disliked, setDisliked] = createSignal(false);
  const [copied, setCopied] = createSignal(false);
  const [fitCount, setFitCount] = createSignal(Number.POSITIVE_INFINITY);
  let copyTimer: number | undefined;
  let actionsRow: HTMLDivElement | undefined;
  let measureRow: HTMLDivElement | undefined;

  onCleanup(() => {
    if (copyTimer) window.clearTimeout(copyTimer);
  });

  const copyLink = async () => {
    try {
      await copyText(window.location.href);
      setCopied(true);
      if (copyTimer) window.clearTimeout(copyTimer);
      copyTimer = window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard access can be blocked; leave the label unchanged.
    }
  };

  const actions = (): BottomAction[] => [
    {
      key: "like",
      label: "Like",
      icon: (
        <ThumbsUpIcon class={cn("size-4", liked() && "fill-current")} />
      ),
      variant: liked() ? "secondary" : "outline",
      onClick: () => {
        const next = !liked();
        setLiked(next);
        if (next) setDisliked(false);
      },
    },
    {
      key: "dislike",
      label: "Dislike",
      icon: (
        <ThumbsDownIcon class={cn("size-4", disliked() && "fill-current")} />
      ),
      variant: disliked() ? "secondary" : "outline",
      onClick: () => {
        const next = !disliked();
        setDisliked(next);
        if (next) setLiked(false);
      },
    },
    {
      key: "favorite",
      label: favorited() ? "Favorited" : "Favorite",
      icon: (
        <HeartIcon class={cn("size-4", favorited() && "fill-current")} />
      ),
      variant: favorited() ? "secondary" : "outline",
      onClick: () => setFavorited((value) => !value),
    },
    {
      key: "share",
      label: copied() ? "Copied" : "Share",
      icon: (
        <Show when={copied()} fallback={<CopyIcon class="size-4" />}>
          <CheckIcon class="size-4" />
        </Show>
      ),
      variant: "outline",
      onClick: () => void copyLink(),
    },
    {
      key: "report",
      label: "Report",
      icon: <FlagIcon class="size-4" />,
      variant: "outline",
    },
  ];

  const computeFit = () => {
    if (!actionsRow || !measureRow) return;
    const list = actions();
    const buttons = Array.from(
      measureRow.querySelectorAll<HTMLElement>("button"),
    );
    if (buttons.length !== list.length) return;

    const gap = 8;
    const menuWidth = 40;
    const available = actionsRow.clientWidth;
    const widths = buttons.map((button) => button.offsetWidth);
    const total =
      widths.reduce((sum, width) => sum + width, 0) +
      gap * Math.max(0, widths.length - 1);

    if (total <= available) {
      setFitCount(list.length);
      return;
    }

    const limit = available - menuWidth - gap;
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
    if (actionsRow) observer.observe(actionsRow);
    window.requestAnimationFrame(computeFit);
    return () => observer.disconnect();
  });

  // Labels can change width (Favorite/Favorited, Share/Copied), so remeasure.
  createEffect(
    () => `${liked()}|${disliked()}|${favorited()}|${copied()}`,
    () => {
      window.requestAnimationFrame(computeFit);
    },
  );

  const visibleActions = () => actions().slice(0, fitCount());
  const hiddenActions = () => actions().slice(fitCount());

  const runAction = (key: unknown) => {
    actions()
      .find((action) => action.key === key)
      ?.onClick?.();
  };

  const creatorHref = () =>
    props.ownerUsername
      ? `/users/${encodeURIComponent(props.ownerUsername)}`
      : undefined;

  const history = () => {
    const entries: { label: string; timestamp: number }[] = [];
    if (props.createdAt) {
      entries.push({ label: "Published", timestamp: props.createdAt });
    }
    if (props.updatedAt && props.updatedAt !== props.createdAt) {
      entries.push({ label: "Last updated", timestamp: props.updatedAt });
    }
    return entries;
  };

  return (
    <div class="w-full space-y-8">
      <header class="grid grid-cols-1 items-start gap-5 md:grid-cols-[minmax(0,clamp(180px,26vw,480px))_minmax(0,1fr)]">
        <div class="flex w-full flex-col gap-2">
          <div class="border-border bg-muted relative aspect-square overflow-hidden rounded-xl border">
            <Show
              when={props.avatarUrl}
              fallback={
                <div class="text-muted-foreground grid size-full place-items-center">
                  <Show
                    when={props.kind === "bots"}
                    fallback={<BookIcon class="size-12" />}
                  >
                    <BotIcon class="size-12" />
                  </Show>
                </div>
              }
            >
              {(src) => (
                <img
                  src={src()}
                  alt=""
                  class="size-full object-cover"
                />
              )}
            </Show>

            <div class="bg-primary/90 text-primary-foreground absolute top-2 right-2 flex flex-col gap-1 rounded-lg px-2 py-1.5 text-[11px] font-medium shadow-sm backdrop-blur">
              <span
                class="inline-flex items-center gap-1"
                title={`${props.tags.length} tags`}
              >
                <TagIcon class="size-3" />
                {props.tags.length}
              </span>
              <span
                class="inline-flex items-center gap-1"
                title={`${props.languages.length} languages`}
              >
                <LanguagesIcon class="size-3" />
                {props.languages.length}
              </span>
            </div>
          </div>

          <a href={props.actionHref} class={cn(buttonVariants(), "w-full")}>
            <Show
              when={props.kind === "bots"}
              fallback={<SparklesIcon class="size-4" />}
            >
              <MessageIcon class="size-4" />
            </Show>
            {props.actionLabel}
          </a>

          <div class="flex gap-2">
            <Show when={props.onDownload}>
              <Button
                variant="secondary"
                class="min-w-0 flex-1 px-2"
                onClick={() => props.onDownload?.()}
              >
                <DownloadIcon class="size-4" />
                Download
              </Button>
            </Show>
            <Button
              variant="secondary"
              class="min-w-0 flex-1 px-2"
              onClick={() => void copyLink()}
            >
              <Show when={copied()} fallback={<CopyIcon class="size-4" />}>
                <CheckIcon class="size-4" />
              </Show>
              {copied() ? "Copied" : "Copy link"}
            </Button>
          </div>
        </div>

        <div class="min-w-0 flex-1 space-y-3">
          <div class="space-y-1">
            <h1 class="text-2xl font-bold tracking-tight sm:text-3xl">
              {props.title}
            </h1>
            <Show when={props.tagline}>
              <p class="text-primary text-base font-semibold">
                {props.tagline}
              </p>
            </Show>
          </div>

          <Show when={props.creatorNote.trim() || props.description}>
            <ExpandableDescription
              text={props.creatorNote.trim() || props.description}
            />
          </Show>

          <div class="flex flex-wrap items-center gap-1.5">
            <Show when={props.nsfw}>
              <Badge variant="destructive">NSFW</Badge>
            </Show>
            <Show when={props.visibility !== "public"}>
              <Badge variant="outline" class="capitalize">
                {props.visibility}
              </Badge>
            </Show>
            <Show when={props.tags.length > 0}>
              <span class="bg-muted text-muted-foreground inline-flex h-5 items-center rounded-md px-1.5">
                <TagIcon class="size-3" />
              </span>
            </Show>
            <For each={props.tags}>
              {(tag) => (
                <a href={`/tags/${encodeURIComponent(tag)}`}>
                  <Badge variant="outline" class="hover:bg-muted font-normal">
                    {tag}
                  </Badge>
                </a>
              )}
            </For>
          </div>

          <div class="text-muted-foreground space-y-0.5 text-sm italic">
            <Show
              when={props.createdAt}
              fallback={
                <Show when={props.byline}>
                  <p>
                    By{" "}
                    <Show
                      when={creatorHref()}
                      fallback={<span class="not-italic">{props.byline}</span>}
                    >
                      {(href) => (
                        <a
                          href={href()}
                          class="text-primary not-italic hover:underline"
                        >
                          {props.byline}
                        </a>
                      )}
                    </Show>
                  </p>
                </Show>
              }
            >
              {(created) => (
                <p>
                  Created on {formatDate(created())}
                  <Show
                    when={creatorHref()}
                    fallback={
                      <Show when={props.byline}>
                        <span> by {props.byline}</span>
                      </Show>
                    }
                  >
                    {(href) => (
                      <>
                        {" "}
                        by{" "}
                        <a
                          href={href()}
                          class="text-primary not-italic hover:underline"
                        >
                          {props.byline}
                        </a>
                      </>
                    )}
                  </Show>
                </p>
              )}
            </Show>
            <Show when={props.updatedAt}>
              {(updated) => <p>Last Updated: {formatDateTime(updated())}</p>}
            </Show>
          </div>
        </div>
      </header>

      <div class="border-border bg-card overflow-hidden rounded-xl border">
        <DetailSection
          title={`Definitions - May contain spoilers (Total ${props.totalTokens.toLocaleString()} token(s). Permanent: ${props.permanentTokens.toLocaleString()} token(s))`}
        >
          {props.definitions}
        </DetailSection>

        <DetailSection title="Discussion">
          <p class="text-muted-foreground">
            No discussion yet. Comments will appear here once this page opens
            for discussion.
          </p>
        </DetailSection>

        <DetailSection title="Shared public chats">
          <p class="text-muted-foreground">
            No public chats have been shared yet.
          </p>
        </DetailSection>

        <DetailSection title="Gallery">
          <Show
            when={props.avatarUrl}
            fallback={
              <p class="text-muted-foreground">No gallery images yet.</p>
            }
          >
            {(src) => (
              <div class="flex flex-wrap gap-3">
                <img
                  src={src()}
                  alt={`${props.title} artwork`}
                  class="border-border size-28 rounded-lg border object-cover"
                />
              </div>
            )}
          </Show>
        </DetailSection>

        <DetailSection title="Forks">
          <p class="text-muted-foreground">No forks yet.</p>
        </DetailSection>

        <DetailSection title="Version history">
          <Show
            when={history().length > 0}
            fallback={
              <p class="text-muted-foreground">No version history yet.</p>
            }
          >
            <ul class="space-y-2">
              <For each={history()}>
                {(entry) => (
                  <li class="flex flex-wrap items-baseline justify-between gap-2">
                    <span class="font-medium">{entry.label}</span>
                    <span class="text-muted-foreground text-xs">
                      {formatDateTime(entry.timestamp)}
                    </span>
                  </li>
                )}
              </For>
            </ul>
          </Show>
        </DetailSection>
      </div>

      <div
        ref={actionsRow}
        class="relative flex w-full min-w-0 items-center justify-end gap-2"
      >
        <For each={visibleActions()}>
          {(action) => (
            <Button
              variant={action.variant}
              class="grow basis-0 sm:grow-0 sm:basis-auto"
              onClick={action.onClick}
            >
              {action.icon}
              {action.label}
            </Button>
          )}
        </For>

        <Show when={hiddenActions().length > 0}>
          <DropdownMenu onAction={runAction}>
            <DropdownMenuTrigger
              render={(partProps) => (
                <Button
                  {...partProps}
                  variant="outline"
                  size="icon"
                  aria-label="More actions"
                  title="More actions"
                >
                  <MoreHorizontalIcon class="size-4" />
                </Button>
              )}
            />
            <DropdownMenuContent align="end">
              <For each={hiddenActions()}>
                {(action) => (
                  <DropdownMenuItem value={action.key}>
                    {action.icon}
                    {action.label}
                  </DropdownMenuItem>
                )}
              </For>
            </DropdownMenuContent>
          </DropdownMenu>
        </Show>

        <div
          ref={measureRow}
          aria-hidden="true"
          class="pointer-events-none invisible absolute top-0 left-0 flex h-0 items-center gap-2 overflow-hidden"
        >
          <For each={actions()}>
            {(action) => (
              <Button variant="outline" tabindex={-1}>
                {action.icon}
                {action.label}
              </Button>
            )}
          </For>
        </div>
      </div>

      <section class="space-y-4">
        <h2 class="text-center text-lg font-bold tracking-tight">
          You May Also Like
        </h2>
        <Show
          when={props.related.length > 0}
          fallback={
            <p class="text-muted-foreground text-center text-sm">
              No results.
            </p>
          }
        >
          <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <For each={props.related}>
              {(entry) => <CatalogCard item={entry} kind={props.kind} />}
            </For>
          </div>
        </Show>
      </section>
    </div>
  );
}
