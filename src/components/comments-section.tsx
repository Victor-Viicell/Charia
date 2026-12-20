import { For, Show, createMemo, createSignal, onSettled } from "solid-js";
import { type JSX } from "@solidjs/web";

import {
  ChevronDownIcon,
  MessageIcon,
  MoreHorizontalIcon,
  ThumbsDownIcon,
  ThumbsUpIcon,
  TrashIcon,
  XIcon,
} from "~/components/icons";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { Avatar, AvatarFallback, AvatarImage } from "~/components/ui/avatar";
import { Button } from "~/components/ui/button";
import { Textarea } from "~/components/ui/textarea";
import { getInitials } from "~/components/layout/app-shell";
import { useAuth } from "~/lib/auth";
import {
  deleteComment,
  fetchComments,
  postComment,
  voteComment,
  type CommentItem,
  type CommentTargetType,
} from "~/lib/comments";
import { cn } from "~/lib/utils";

type SortOrder = "top" | "recent";

/** Compact relative timestamp, e.g. "just now", "5m", "3h", "2d". */
function timeAgo(timestamp: number): string {
  const diff = Math.max(0, Date.now() - timestamp);
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  const weeks = Math.floor(days / 7);
  if (weeks < 5) return `${weeks}w`;
  return new Date(timestamp).toLocaleDateString(undefined, {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

/** Apply a vote to a comment locally (optimistic UI). */
function withVote(comment: CommentItem, next: -1 | 0 | 1): CommentItem {
  let { likes, dislikes } = comment;
  if (comment.myVote === 1) likes = Math.max(0, likes - 1);
  if (comment.myVote === -1) dislikes = Math.max(0, dislikes - 1);
  if (next === 1) likes += 1;
  if (next === -1) dislikes += 1;
  return {
    ...comment,
    likes,
    dislikes,
    score: likes - dislikes,
    myVote: next,
  };
}

export interface CommentsSectionProps {
  targetType: CommentTargetType;
  targetId: string;
}

/** Threaded comments for a bot or lorebook: post, reply, like/dislike, delete. */
export function CommentsSection(props: CommentsSectionProps) {
  const auth = useAuth();

  const [comments, setComments] = createSignal<CommentItem[]>([]);
  const [loading, setLoading] = createSignal(true);
  const [error, setError] = createSignal<string | null>(null);
  const [sort, setSort] = createSignal<SortOrder>("top");
  const [draft, setDraft] = createSignal("");
  const [replyTo, setReplyTo] = createSignal<CommentItem | null>(null);
  const [submitting, setSubmitting] = createSignal(false);
  const [composerError, setComposerError] = createSignal<string | null>(null);
  const [collapsed, setCollapsed] = createSignal<Record<string, boolean>>({});
  const [busyVotes, setBusyVotes] = createSignal<Record<string, boolean>>({});

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await fetchComments(props.targetType, props.targetId);
      setComments(list);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load comments.");
    } finally {
      setLoading(false);
    }
  };

  onSettled(() => {
    void load();
  });

  const total = createMemo(() => comments().length);

  /** Top-level comments with their replies, ordered by the selected sort. */
  const threads = createMemo(() => {
    const repliesByParent = new Map<string, CommentItem[]>();
    const roots: CommentItem[] = [];
    for (const comment of comments()) {
      if (comment.parentId) {
        const list = repliesByParent.get(comment.parentId) ?? [];
        list.push(comment);
        repliesByParent.set(comment.parentId, list);
      } else {
        roots.push(comment);
      }
    }
    const ordered = [...roots].sort((a, b) => {
      if (sort() === "recent") return b.createdAt - a.createdAt;
      return b.score - a.score || b.createdAt - a.createdAt;
    });
    return ordered.map((comment) => ({
      comment,
      replies: (repliesByParent.get(comment.id) ?? []).sort(
        (a, b) => a.createdAt - b.createdAt,
      ),
    }));
  });

  const updateComment = (id: string, patch: Partial<CommentItem>) => {
    setComments((list) =>
      list.map((comment) =>
        comment.id === id ? { ...comment, ...patch } : comment,
      ),
    );
  };

  const toggleCollapsed = (rootId: string) => {
    setCollapsed((state) => ({ ...state, [rootId]: !state[rootId] }));
  };

  const handleVote = async (comment: CommentItem, value: 1 | -1) => {
    if (!auth.isAuthenticated()) {
      setComposerError("Sign in to vote on comments.");
      return;
    }
    if (busyVotes()[comment.id]) return;
    setComposerError(null);
    const next: -1 | 0 | 1 = comment.myVote === value ? 0 : value;
    const previous = comment;
    updateComment(comment.id, withVote(comment, next));
    setBusyVotes((state) => ({ ...state, [comment.id]: true }));
    try {
      const result = await voteComment(comment.id, next);
      updateComment(comment.id, {
        likes: result.likes,
        dislikes: result.dislikes,
        score: result.score,
        myVote: result.myVote,
      });
    } catch (cause) {
      updateComment(comment.id, previous);
      setComposerError(
        cause instanceof Error ? cause.message : "Could not save your vote.",
      );
    } finally {
      setBusyVotes((state) => ({ ...state, [comment.id]: false }));
    }
  };

  const startReply = (comment: CommentItem) => {
    if (!auth.isAuthenticated()) {
      setComposerError("Sign in to reply to comments.");
      return;
    }
    setComposerError(null);
    setReplyTo(comment);
    composerInput?.focus();
  };

  const submit = async () => {
    const body = draft().trim();
    if (!body || submitting()) return;
    if (!auth.isAuthenticated()) {
      setComposerError("Sign in to join the conversation.");
      return;
    }
    setSubmitting(true);
    setComposerError(null);
    try {
      const created = await postComment({
        targetType: props.targetType,
        targetId: props.targetId,
        body,
        parentId: replyTo()?.id ?? null,
      });
      setComments((list) => [...list, created]);
      if (created.parentId) {
        setCollapsed((state) => ({ ...state, [created.parentId!]: false }));
      }
      setDraft("");
      setReplyTo(null);
    } catch (cause) {
      setComposerError(
        cause instanceof Error ? cause.message : "Could not post the comment.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (comment: CommentItem) => {
    if (!window.confirm("Delete this comment and its replies?")) return;
    try {
      await deleteComment(comment.id);
      setComments((list) =>
        list.filter(
          (entry) => entry.id !== comment.id && entry.parentId !== comment.id,
        ),
      );
      if (replyTo()?.id === comment.id) setReplyTo(null);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not delete the comment.",
      );
    }
  };

  let composerInput: HTMLTextAreaElement | undefined;

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      void submit();
    }
  };

  const renderComment = (
    comment: CommentItem,
    options: { isReply: boolean; rootId: string },
  ): JSX.Element => (
    <article
      class={cn(
        "flex gap-3 px-4 py-3",
        options.isReply && "py-2",
      )}
    >
      <Avatar size="sm" class="mt-0.5 size-8 shrink-0">
        <Show when={comment.author.avatarUrl}>
          {(src) => <AvatarImage src={src() ?? ""} alt="" />}
        </Show>
        <AvatarFallback>{getInitials(comment.author.name)}</AvatarFallback>
      </Avatar>

      <div class="min-w-0 flex-1 space-y-1.5">
        <div class="flex items-start justify-between gap-2">
          <p class="min-w-0 text-sm leading-tight">
            <span class="truncate font-semibold">
              @{comment.author.username}
            </span>
            <span class="text-muted-foreground">
              {" "}
              · {timeAgo(comment.createdAt)}
            </span>
            <Show when={comment.edited}>
              <span class="text-muted-foreground"> (edited)</span>
            </Show>
          </p>

          <Show when={comment.mine}>
            <DropdownMenu
              onAction={(key) => {
                if (key === "delete") void handleDelete(comment);
              }}
            >
              <DropdownMenuTrigger
                render={(partProps) => (
                  <button
                    {...partProps}
                    type="button"
                    class="text-muted-foreground hover:text-foreground -mr-1 rounded-md p-1 transition-colors"
                    aria-label="Comment actions"
                  >
                    <MoreHorizontalIcon class="size-4" />
                  </button>
                )}
              />
              <DropdownMenuContent align="end">
                <DropdownMenuItem value="delete">
                  <TrashIcon class="size-4" />
                  Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </Show>
        </div>

        <p class="text-sm leading-relaxed break-words whitespace-pre-line">
          {comment.body}
        </p>

        <div class="text-muted-foreground -ml-1 flex flex-wrap items-center gap-1 text-xs font-medium">
          <button
            type="button"
            onClick={() => void handleVote(comment, 1)}
            aria-pressed={comment.myVote === 1 ? "true" : "false"}
            aria-label="Like comment"
            class={cn(
              "hover:bg-muted hover:text-foreground inline-flex items-center gap-1.5 rounded-full px-2 py-1 transition-colors",
              comment.myVote === 1 && "text-primary hover:text-primary",
            )}
          >
            <ThumbsUpIcon class="size-4" />
            <span>{comment.likes}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleVote(comment, -1)}
            aria-pressed={comment.myVote === -1 ? "true" : "false"}
            aria-label="Dislike comment"
            class={cn(
              "hover:bg-muted hover:text-foreground inline-flex items-center gap-1.5 rounded-full px-2 py-1 transition-colors",
              comment.myVote === -1 && "text-destructive hover:text-destructive",
            )}
          >
            <ThumbsDownIcon class="size-4" />
            <Show when={comment.dislikes > 0}>
              <span>{comment.dislikes}</span>
            </Show>
          </button>

          <button
            type="button"
            onClick={() => startReply(comment)}
            class="hover:bg-muted hover:text-foreground inline-flex items-center gap-1.5 rounded-full px-2 py-1 transition-colors"
          >
            <MessageIcon class="size-4" />
            Reply
          </button>
        </div>
      </div>
    </article>
  );

  return (
    <div class="bg-card flex flex-col">
      <div class="border-border flex items-center justify-between gap-3 border-b px-4 py-3">
        <h3 class="text-base font-semibold tracking-tight">
          Comments
          <span class="text-muted-foreground ml-1.5 text-sm font-normal">
            {total()}
          </span>
        </h3>
        <div class="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setSort("top")}
            aria-pressed={sort() === "top" ? "true" : "false"}
            class={cn(
              "rounded-full px-3 py-1 text-sm font-medium transition-colors",
              sort() === "top"
                ? "bg-foreground text-background"
                : "bg-muted text-muted-foreground hover:text-foreground",
            )}
          >
            Top
          </button>
          <button
            type="button"
            onClick={() => setSort("recent")}
            aria-pressed={sort() === "recent" ? "true" : "false"}
            class={cn(
              "rounded-full px-3 py-1 text-sm font-medium transition-colors",
              sort() === "recent"
                ? "bg-foreground text-background"
                : "bg-muted text-muted-foreground hover:text-foreground",
            )}
          >
            Newest
          </button>
        </div>
      </div>

      <Show when={error()}>
        {(message) => (
          <p class="text-destructive px-4 py-3 text-sm">{message()}</p>
        )}
      </Show>

      <Show
        when={!loading()}
        fallback={
          <p class="text-muted-foreground px-4 py-8 text-center text-sm">
            Loading comments…
          </p>
        }
      >
        <Show
          when={threads().length > 0}
          fallback={
            <p class="text-muted-foreground px-4 py-8 text-center text-sm">
              No comments yet. Be the first to share your thoughts.
            </p>
          }
        >
          <div class="divide-border divide-y">
            <For each={threads()}>
              {({ comment, replies }) => (
                <div>
                  {renderComment(comment, {
                    isReply: false,
                    rootId: comment.id,
                  })}

                  <Show when={replies.length > 0}>
                    <div class="pl-7 sm:pl-9">
                      <Show when={!collapsed()[comment.id]}>
                        <div class="border-border ml-4 border-l">
                          <For each={replies}>
                            {(reply) =>
                              renderComment(reply, {
                                isReply: true,
                                rootId: comment.id,
                              })
                            }
                          </For>
                        </div>
                      </Show>
                      <button
                        type="button"
                        onClick={() => toggleCollapsed(comment.id)}
                        class="text-muted-foreground hover:text-foreground mb-3 ml-4 inline-flex items-center gap-1 text-xs font-medium transition-colors"
                      >
                        <ChevronDownIcon
                          class={cn(
                            "size-3.5 transition-transform",
                            !collapsed()[comment.id] && "rotate-180",
                          )}
                        />
                        {replies.length}{" "}
                        {replies.length === 1 ? "reply" : "replies"}
                      </button>
                    </div>
                  </Show>
                </div>
              )}
            </For>
          </div>
        </Show>
      </Show>

      <div class="border-border bg-muted/30 border-t p-3 sm:p-4">
        <Show when={composerError()}>
          {(message) => (
            <p class="text-destructive mb-2 text-xs">{message()}</p>
          )}
        </Show>

        <Show
          when={auth.isAuthenticated()}
          fallback={
            <div class="flex flex-wrap items-center justify-between gap-2 px-1 py-1">
              <p class="text-muted-foreground text-sm">
                Sign in to join the conversation.
              </p>
              <a
                href="/login"
                class="bg-primary text-primary-foreground hover:bg-primary/80 inline-flex h-8 items-center rounded-md px-3 text-sm font-medium transition-colors"
              >
                Sign in
              </a>
            </div>
          }
        >
          <div class="space-y-2">
            <Show when={replyTo()}>
              {(target) => (
                <div class="text-muted-foreground flex items-center gap-2 px-1 text-xs">
                  <span>
                    Replying to{" "}
                    <span class="text-foreground font-medium">
                      @{target().author.username}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setReplyTo(null)}
                    class="hover:text-foreground inline-flex items-center"
                    aria-label="Cancel reply"
                  >
                    <XIcon class="size-3.5" />
                  </button>
                </div>
              )}
            </Show>

            <div class="flex items-end gap-2">
              <Avatar size="sm" class="mb-1 size-8 shrink-0">
                <Show when={auth.user()?.avatarUrl}>
                  {(src) => <AvatarImage src={src() ?? ""} alt="" />}
                </Show>
                <AvatarFallback>
                  {getInitials(auth.user()?.displayName ?? "You")}
                </AvatarFallback>
              </Avatar>

              <Textarea
                ref={(el) => {
                  composerInput = el;
                }}
                rows={1}
                value={draft()}
                onInput={(event) => setDraft(event.currentTarget.value)}
                onKeyDown={onKeyDown}
                maxlength={2000}
                placeholder={
                  replyTo()
                    ? `Reply to @${replyTo()!.author.username}…`
                    : "Add a comment…"
                }
                class="bg-background max-h-40 min-h-10 flex-1 rounded-2xl px-4 py-2.5"
              />

              <Show when={draft().trim().length > 0 || replyTo()}>
                <Button
                  type="button"
                  size="sm"
                  class="mb-0.5 rounded-full px-4"
                  disabled={submitting() || draft().trim().length === 0}
                  onClick={() => void submit()}
                >
                  {submitting() ? "Posting…" : "Post"}
                </Button>
              </Show>
            </div>
          </div>
        </Show>
      </div>
    </div>
  );
}
