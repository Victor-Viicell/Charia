import { For, Show, createEffect, createSignal, onCleanup, onSettled } from "solid-js";
import { type JSX } from "@solidjs/web";

import { CatalogCard } from "~/components/catalog-card";
import { CommentsSection } from "~/components/comments-section";
import { ReportDialog } from "~/components/report-dialog";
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
import { copyText } from "~/lib/clipboard";
import {
  fetchEngagement,
  updateEngagement,
  type EngagementTargetType,
} from "~/lib/content";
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
  /** Slug the item is stored under; comments are attached to it. */
  contentId: string;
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
  /** Link to the localization page, shown to the owner. */
  localizeHref?: string;
  actionHref?: string;
  actionLabel: string;
  /** When provided, the primary action runs this instead of navigating. */
  onAction?: () => void | Promise<void>;
  actionBusy?: boolean;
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
  const [idCopied, setIdCopied] = createSignal(false);
  const [fitCount, setFitCount] = createSignal(Number.POSITIVE_INFINITY);
  const [detailTab, setDetailTab] = createSignal<"recommendations" | "comments">(
    "recommendations",
  );
  const [reportOpen, setReportOpen] = createSignal(false);
  let copyTimer: number | undefined;
  let idCopyTimer: number | undefined;
  let actionsRow: HTMLDivElement | undefined;
  let measureRow: HTMLDivElement | undefined;

  onCleanup(() => {
    if (copyTimer) window.clearTimeout(copyTimer);
    if (idCopyTimer) window.clearTimeout(idCopyTimer);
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

  const copyId = async () => {
    try {
      await copyText(props.contentId);
      setIdCopied(true);
      if (idCopyTimer) window.clearTimeout(idCopyTimer);
      idCopyTimer = window.setTimeout(() => setIdCopied(false), 1500);
    } catch {
      // Clipboard access can be blocked; leave the button unchanged.
    }
  };

  const targetType = (): EngagementTargetType =>
    props.kind === "bots" ? "bot" : "lorebook";
  let engagementSeq = 0;

  createEffect(
    () => [targetType(), props.contentId] as const,
    ([type, id]) => {
      const seq = ++engagementSeq;
      if (!id) return;
      void fetchEngagement(type, id)
        .then((summary) => {
          if (seq !== engagementSeq) return;
          setLiked(summary.myVote === 1);
          setDisliked(summary.myVote === -1);
          setFavorited(summary.myFavorite);
        })
        .catch(() => undefined);
    },
  );

  const sendEngagement = (patch: { vote?: -1 | 0 | 1; favorite?: boolean }) => {
    void updateEngagement({
      targetType: targetType(),
      targetId: props.contentId,
      ...patch,
    })
      .then((summary) => {
        setLiked(summary.myVote === 1);
        setDisliked(summary.myVote === -1);
        setFavorited(summary.myFavorite);
      })
      .catch(() => undefined);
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
        const nextVote = liked() ? 0 : 1;
        setLiked(nextVote === 1);
        if (nextVote === 1) setDisliked(false);
        sendEngagement({ vote: nextVote });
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
        const nextVote = disliked() ? 0 : -1;
        setDisliked(nextVote === -1);
        if (nextVote === -1) setLiked(false);
        sendEngagement({ vote: nextVote });
      },
    },
    {
      key: "favorite",
      label: favorited() ? "Favorited" : "Favorite",
      icon: (
        <HeartIcon class={cn("size-4", favorited() && "fill-current")} />
      ),
      variant: favorited() ? "secondary" : "outline",
      onClick: () => {
        const next = !favorited();
        setFavorited(next);
        sendEngagement({ favorite: next });
      },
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
      onClick: () => setReportOpen(true),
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

  const actionIcon = () => (
    <Show
      when={props.kind === "bots"}
      fallback={<SparklesIcon class="size-4" />}
    >
      <MessageIcon class="size-4" />
    </Show>
  );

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

          <Show
            when={props.onAction}
            fallback={
              <a href={props.actionHref} class={cn(buttonVariants(), "w-full")}>
                {actionIcon()}
                {props.actionLabel}
              </a>
            }
          >
            <Button
              class="w-full"
              disabled={props.actionBusy}
              onClick={() => void props.onAction?.()}
            >
              {actionIcon()}
              {props.actionBusy ? "Opening…" : props.actionLabel}
            </Button>
          </Show>

          <Show when={props.localizeHref}>
            <a
              href={props.localizeHref}
              class={cn(buttonVariants({ variant: "secondary" }), "w-full")}
            >
              <SparklesIcon class="size-4" />
              Localize
            </a>
          </Show>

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
              <p class="text-primary max-h-24 overflow-y-auto pr-1 text-base font-semibold whitespace-pre-line scrollbar-thin">
                {props.tagline}
              </p>
            </Show>
            <div class="flex flex-wrap items-center gap-1.5 pt-1">
              <span class="text-muted-foreground text-xs">ID</span>
              <code class="bg-muted text-foreground select-all rounded-md px-1.5 py-0.5 font-mono text-xs">
                {props.contentId}
              </code>
              <button
                type="button"
                class="text-muted-foreground hover:text-foreground grid size-6 cursor-pointer place-items-center rounded-md transition-colors"
                aria-label={idCopied() ? "ID copied" : "Copy ID"}
                title={idCopied() ? "Copied" : "Copy ID"}
                onClick={() => void copyId()}
              >
                <Show
                  when={idCopied()}
                  fallback={<CopyIcon class="size-3.5" />}
                >
                  <CheckIcon class="size-3.5" />
                </Show>
              </button>
            </div>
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
        <div class="bg-muted mx-auto flex w-fit max-w-full flex-wrap gap-1 overflow-x-auto rounded-lg p-0.75">
          <Button
            size="sm"
            variant={
              detailTab() === "recommendations" ? "secondary" : "ghost"
            }
            class={cn(
              detailTab() === "recommendations" && "bg-background shadow-sm",
            )}
            onClick={() => setDetailTab("recommendations")}
          >
            Recommendations
          </Button>
          <Button
            size="sm"
            variant={detailTab() === "comments" ? "secondary" : "ghost"}
            class={cn(
              detailTab() === "comments" && "bg-background shadow-sm",
            )}
            onClick={() => setDetailTab("comments")}
          >
            Comments
          </Button>
        </div>

        <Show when={detailTab() === "recommendations"}>
          <Show
            when={props.related.length > 0}
            fallback={
              <p class="text-muted-foreground text-center text-sm">
                No results.
              </p>
            }
          >
            <div class="card-grid">
              <For each={props.related}>
                {(entry) => <CatalogCard item={entry} kind={props.kind} />}
              </For>
            </div>
          </Show>
        </Show>

        <Show when={detailTab() === "comments"}>
          <div class="border-border overflow-hidden rounded-xl border">
            <CommentsSection
              targetType={props.kind === "bots" ? "bot" : "lorebook"}
              targetId={props.contentId}
            />
          </div>
        </Show>
      </section>

      <ReportDialog
        open={reportOpen()}
        onOpenChange={setReportOpen}
        targetType={props.kind === "bots" ? "bot" : "lorebook"}
        targetId={props.contentId}
        targetName={props.title}
        targetLabel={props.kind === "bots" ? "bot" : "lorebook"}
      />
    </div>
  );
}
