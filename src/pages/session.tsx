import { useNavigate, useParams } from "@solidjs/router";
import { For, Show, createEffect, createSignal } from "solid-js";

import { BotSettingsDialog } from "~/components/bot-settings-dialog";
import { getInitials } from "~/components/layout/app-shell";
import {
  ArrowLeftIcon,
  BookIcon,
  BotIcon,
  ChevronDownIcon,
  LockIcon,
  MenuIcon,
  MessageIcon,
  PencilIcon,
  RadioTowerIcon,
  SendIcon,
  SlidersIcon,
  TrashIcon,
  UserIcon,
} from "~/components/icons";
import { Avatar, AvatarFallback, AvatarImage } from "~/components/ui/avatar";
import { Button } from "~/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { Spinner } from "~/components/ui/spinner";
import { Textarea } from "~/components/ui/textarea";
import { NotFoundPanel } from "~/pages/not-found";
import {
  archiveSession,
  fetchSession,
  refreshSessionSnapshot,
  sendSessionMessage,
  type SessionDetail,
  type SessionMessage,
} from "~/lib/content";
import { relativeTime } from "~/lib/time";
import { cn } from "~/lib/utils";

/** Renders `*actions*` as italics and `**emphasis**` as bold, like the chat reference. */
function MessageText(props: { text: string }) {
  const parts = () =>
    props.text.split(/(\*\*[\s\S]*?\*\*|\*[\s\S]*?\*)/g);

  return (
    <For each={parts()}>
      {(part) => {
        if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
          return <strong class="font-semibold">{part.slice(2, -2)}</strong>;
        }
        if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
          return <em>{part.slice(1, -1)}</em>;
        }
        return <>{part}</>;
      }}
    </For>
  );
}

function SessionTopBar(props: {
  backHref: string;
  backLabel: string;
  loading?: boolean;
  title?: string;
}) {
  return (
    <header class="border-border bg-background shrink-0 border-b">
      <div class="mx-auto flex w-full max-w-5xl items-center justify-between gap-2 px-3 py-2">
        <a
          href={props.backHref}
          class="text-muted-foreground hover:bg-muted hover:text-foreground inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-medium transition-colors"
        >
          <ArrowLeftIcon class="size-4" />
          {props.backLabel}
        </a>
        <Show
          when={props.loading}
          fallback={
            <span class="text-sm font-medium">{props.title ?? "Session"}</span>
          }
        >
          <Spinner class="text-muted-foreground size-4" />
        </Show>
        <span class="w-16 shrink-0" aria-hidden="true" />
      </div>
    </header>
  );
}

/** `/sessions/:session_id` — standalone chat screen with its own header. */
export function SessionPage() {
  const params = useParams();
  const navigate = useNavigate();
  const sessionId = () => (params.session_id ?? "").trim();

  const [session, setSession] = createSignal<SessionDetail | null>(null);
  const [messages, setMessages] = createSignal<SessionMessage[]>([]);
  const [draft, setDraft] = createSignal("");
  const [bioOpen, setBioOpen] = createSignal(false);
  const [settingsOpen, setSettingsOpen] = createSignal(false);
  const [loading, setLoading] = createSignal(true);
  const [sending, setSending] = createSignal(false);
  const [refreshing, setRefreshing] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  let endEl: HTMLDivElement | undefined;
  let loadSeq = 0;

  createEffect(
    () => sessionId(),
    (id) => {
      const seq = ++loadSeq;
      setSession(null);
      setMessages([]);
      setDraft("");
      setBioOpen(false);
      setError(null);
      setLoading(true);
      if (!id) {
        setLoading(false);
        return;
      }
      void fetchSession(id)
        .then((loaded) => {
          if (seq !== loadSeq) return;
          setSession(loaded);
          setMessages(loaded.messages);
        })
        .catch(() => {
          if (seq !== loadSeq) return;
          setSession(null);
        })
        .finally(() => {
          if (seq === loadSeq) setLoading(false);
        });
    },
  );

  createEffect(
    () => (loading() ? -1 : messages().length),
    () => {
      if (loading()) return;
      window.requestAnimationFrame(() => {
        endEl?.scrollIntoView({ block: "end" });
      });
    },
  );

  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    const content = draft().trim();
    if (!content || sending() || !session()) return;
    setSending(true);
    setError(null);
    try {
      const message = await sendSessionMessage(sessionId(), content);
      setMessages((current) => [...current, message]);
      setDraft("");
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Could not send the message.",
      );
    } finally {
      setSending(false);
    }
  };

  const refreshSnapshot = async () => {
    if (refreshing() || !session()) return;
    setRefreshing(true);
    setError(null);
    try {
      const updated = await refreshSessionSnapshot(sessionId());
      setSession(updated);
      setMessages(updated.messages);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Could not update the session.",
      );
    } finally {
      setRefreshing(false);
    }
  };

  const archive = async () => {
    try {
      await archiveSession(sessionId());
      navigate("/my_sessions");
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Could not archive the session.",
      );
    }
  };

  return (
    <div class="bg-background flex h-dvh flex-col overflow-hidden">
      <Show
        when={!loading()}
        fallback={
          <>
            <SessionTopBar backHref="/my_sessions" backLabel="Back" loading />
            <div class="grid flex-1 place-items-center">
              <Spinner class="text-muted-foreground size-6" />
            </div>
          </>
        }
      >
        <Show
          when={session()}
          fallback={
            <>
              <SessionTopBar
                backHref="/my_sessions"
                backLabel="Back"
                title="Session"
              />
              <div class="min-h-0 flex-1 overflow-y-auto p-4">
                <NotFoundPanel
                  title="Session not found"
                  description="We couldn't find that session. It may have been removed or belongs to another account."
                  backHref="/my_sessions"
                  backLabel="Back to sessions"
                />
              </div>
            </>
          }
        >
          {(current) => {
            const bot = () => current().bot;
            const snapshot = () => current().botSnapshot;
            const botHref = () => `/bots/${encodeURIComponent(bot().slug)}`;
            const speaker = () =>
              (current().botOverrides?.inChatName ?? bot().inChatName ?? "").trim() ||
              bot().name;
            const tagline = () => snapshot()?.tagline?.trim() ?? "";
            const bio = () =>
              (current().botOverrides?.description ??
                snapshot()?.description ??
                "").trim();
            const scenario = () =>
              (current().botOverrides?.scenario ??
                snapshot()?.scenario ??
                "").trim();
            const hasBio = () => Boolean(tagline() || bio() || scenario());

            const runMenu = (value: unknown) => {
              if (value === "settings") setSettingsOpen(true);
              else if (value === "update") void refreshSnapshot();
              else if (value === "view") navigate(botHref());
              else if (value === "sessions") navigate("/my_sessions");
              else if (value === "archive") void archive();
            };

            return (
              <>
                <header class="border-border bg-background shrink-0 border-b">
                  <div class="mx-auto flex w-full max-w-5xl items-center justify-between gap-2 px-3 py-2">
                    <a
                      href={botHref()}
                      class="text-muted-foreground hover:bg-muted hover:text-foreground inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-medium transition-colors"
                      title={`Back to ${bot().name}`}
                    >
                      <ArrowLeftIcon class="size-4" />
                      Back
                    </a>

                    <div class="flex items-center gap-1.5">
                      <Show when={current().snapshotAt}>
                        {(at) => (
                          <span
                            class="bg-muted/70 text-muted-foreground hidden items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] sm:inline-flex"
                            title={`Snapshot captured ${new Date(at()).toLocaleString()}`}
                          >
                            <LockIcon class="size-3" />
                            snapshot · {relativeTime(at())}
                          </span>
                        )}
                      </Show>
                      <DropdownMenu onAction={runMenu}>
                        <DropdownMenuTrigger
                          render={(partProps) => (
                            <button
                              type="button"
                              {...partProps}
                              class="text-muted-foreground hover:bg-muted hover:text-foreground grid size-9 shrink-0 cursor-pointer place-items-center rounded-full transition-colors"
                              aria-label="Session menu"
                              title="Session menu"
                            >
                              <MenuIcon class="size-5" />
                            </button>
                          )}
                        />
                        <DropdownMenuContent align="end" class="w-48">
                          <DropdownMenuItem value="settings">
                            <SlidersIcon />
                            Bot settings
                          </DropdownMenuItem>
                          <DropdownMenuItem value="update">
                            <PencilIcon />
                            Update bot
                          </DropdownMenuItem>
                          <DropdownMenuItem value="view">
                            <BotIcon />
                            View bot
                          </DropdownMenuItem>
                          <DropdownMenuItem value="sessions">
                            <MessageIcon />
                            All sessions
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            value="archive"
                            variant="destructive"
                          >
                            <TrashIcon />
                            Archive session
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </div>

                  <div class="mx-auto flex w-full max-w-5xl items-center gap-3 px-4 pb-2">
                    <div class="bg-border h-px flex-1" />
                    <button
                      type="button"
                      class="text-foreground/90 hover:text-foreground inline-flex max-w-[70vw] cursor-pointer items-center gap-1.5 text-sm font-medium transition-colors"
                      aria-expanded={bioOpen() ? "true" : "false"}
                      aria-controls="session-bio"
                      onClick={() => setBioOpen((open) => !open)}
                    >
                      <LockIcon class="text-muted-foreground size-3.5 shrink-0" />
                      <span class="truncate">{bot().name}</span>
                      <ChevronDownIcon
                        class={cn(
                          "text-muted-foreground size-3.5 shrink-0 transition-transform",
                          bioOpen() && "rotate-180",
                        )}
                      />
                    </button>
                    <div class="bg-border h-px flex-1" />
                  </div>

                  <Show when={bioOpen()}>
                    <div
                      id="session-bio"
                      class="mx-auto w-full max-w-3xl px-4 pb-3"
                    >
                      <div class="border-border bg-card max-h-60 space-y-2 overflow-y-auto rounded-xl border p-3 text-sm leading-relaxed">
                        <Show when={tagline()}>
                          <p class="text-primary font-medium whitespace-pre-line">
                            {tagline()}
                          </p>
                        </Show>
                        <Show when={bio()}>
                          <p class="whitespace-pre-line">{bio()}</p>
                        </Show>
                        <Show when={scenario()}>
                          <p class="text-muted-foreground whitespace-pre-line">
                            Scenario: {scenario()}
                          </p>
                        </Show>
                        <Show when={!hasBio()}>
                          <p class="text-muted-foreground">
                            No description in this snapshot.
                          </p>
                        </Show>
                        <div class="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                          <Show when={current().lorebook}>
                            {(lorebook) => (
                              <a
                                href={`/lorebooks/${encodeURIComponent(lorebook().slug)}`}
                                class="hover:text-foreground hover:underline"
                              >
                                Lorebook: {lorebook().name}
                              </a>
                            )}
                          </Show>
                          <a
                            href={botHref()}
                            class="hover:text-foreground hover:underline"
                          >
                            Open character page
                          </a>
                        </div>
                      </div>
                    </div>
                  </Show>
                </header>

                <main class="min-h-0 flex-1 overflow-y-auto">
                  <div class="mx-auto flex w-full max-w-3xl flex-col gap-6 px-3 py-4 sm:px-4">
                    <p class="text-muted-foreground text-center text-[11px]">
                      All replies are a work of fiction, generated by AI.
                    </p>

                    <Show
                      when={messages().length > 0}
                      fallback={
                        <p class="text-muted-foreground py-16 text-center text-sm">
                          No messages yet. Say hello to {speaker()}.
                        </p>
                      }
                    >
                      <For each={messages()}>
                        {(message) => {
                          const isUser = message.role === "user";
                          return (
                            <article
                              class={cn(
                                "flex gap-3",
                                isUser && "flex-row-reverse",
                              )}
                            >
                              <Avatar class="mt-0.5 size-10 shrink-0 rounded-xl after:rounded-xl">
                                <Show when={isUser ? null : bot().avatarUrl}>
                                  {(src) => (
                                    <AvatarImage
                                      src={src() ?? ""}
                                      alt=""
                                      class="rounded-xl"
                                    />
                                  )}
                                </Show>
                                <AvatarFallback class="rounded-xl">
                                  {isUser ? (
                                    <UserIcon class="size-5" />
                                  ) : (
                                    getInitials(speaker())
                                  )}
                                </AvatarFallback>
                              </Avatar>
                              <div
                                class={cn(
                                  "min-w-0 flex-1 space-y-1",
                                  isUser && "flex flex-col items-end",
                                )}
                              >
                                <p
                                  class={cn(
                                    "text-xs font-medium",
                                    isUser
                                      ? "text-muted-foreground"
                                      : "text-foreground/80",
                                  )}
                                >
                                  {isUser ? "You" : speaker()}
                                </p>
                                <div
                                  class={cn(
                                    "text-[15px] leading-relaxed whitespace-pre-line",
                                    isUser
                                      ? "bg-muted/60 max-w-[85%] rounded-2xl px-3.5 py-2.5"
                                      : "text-foreground",
                                  )}
                                >
                                  <MessageText text={message.content} />
                                </div>
                              </div>
                            </article>
                          );
                        }}
                      </For>
                    </Show>
                    <div ref={endEl} />
                  </div>
                </main>

                <div class="shrink-0 px-3 pb-3 sm:px-4">
                  <Show when={error()}>
                    {(message) => (
                      <p class="text-destructive mb-2 text-center text-sm">
                        {message()}
                      </p>
                    )}
                  </Show>

                  <form
                    onSubmit={submit}
                    class="border-border bg-card mx-auto w-full max-w-3xl rounded-2xl border p-2 shadow-sm"
                  >
                    <label class="sr-only" for="session-message">
                      Message {speaker()}
                    </label>
                    <Textarea
                      id="session-message"
                      value={draft()}
                      rows={1}
                      class="max-h-48 min-h-14 w-full resize-none border-0 bg-transparent px-2 py-1.5 text-[15px] leading-relaxed focus-visible:ring-0 dark:bg-transparent"
                      placeholder="Enter to send. Shift+Enter for linebreak."
                      onInput={(event) => setDraft(event.currentTarget.value)}
                      onKeyDown={(event) => {
                        if (
                          event.key === "Enter" &&
                          !event.shiftKey &&
                          !event.isComposing
                        ) {
                          event.preventDefault();
                          event.currentTarget.form?.requestSubmit();
                        }
                      }}
                    />

                    <div class="flex items-center justify-between gap-2 pt-1">
                      <div class="flex min-w-0 items-center gap-2">
                        <Show when={current().lorebook}>
                          {(lorebook) => (
                            <a
                              href={`/lorebooks/${encodeURIComponent(lorebook().slug)}`}
                              class="border-border text-muted-foreground hover:bg-muted hover:text-foreground inline-flex max-w-40 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors"
                              title={`Lorebook: ${lorebook().name}`}
                            >
                              <BookIcon class="size-3.5 shrink-0" />
                              <span class="truncate">{lorebook().name}</span>
                            </a>
                          )}
                        </Show>
                        <button
                          type="button"
                          class="border-border text-muted-foreground hover:bg-muted hover:text-foreground inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors disabled:opacity-50"
                          disabled={refreshing()}
                          onClick={() => void refreshSnapshot()}
                          title="Update bot from the current character and lorebook"
                        >
                          <RadioTowerIcon
                            class={cn(
                              "size-3.5 shrink-0",
                              refreshing() && "animate-pulse",
                            )}
                          />
                          {refreshing() ? "Updating…" : "Update bot"}
                        </button>
                      </div>

                      <Button
                        type="submit"
                        size="icon"
                        class="rounded-full"
                        disabled={sending() || !draft().trim()}
                        aria-label="Send message"
                        title="Send message"
                      >
                        <SendIcon class="size-4" />
                      </Button>
                    </div>
                  </form>
                </div>

                <BotSettingsDialog
                  open={settingsOpen()}
                  onOpenChange={setSettingsOpen}
                  sessionId={sessionId()}
                  snapshot={current().botSnapshot}
                  overrides={current().botOverrides}
                  snapshotAt={current().snapshotAt}
                  onUpdated={(updated) => {
                    setSession(updated);
                    setMessages(updated.messages);
                  }}
                />
              </>
            );
          }}
        </Show>
      </Show>
    </div>
  );
}
