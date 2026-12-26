import { useNavigate, useParams } from "@solidjs/router";
import { For, Show, createEffect, createSignal } from "solid-js";

import { AllSessionsDialog } from "~/components/all-sessions-dialog";
import { BotSettingsDialog } from "~/components/bot-settings-dialog";
import { ConfirmDialog } from "~/components/confirm-dialog";
import { getInitials } from "~/components/layout/app-shell";
import { SessionMemoryDialog } from "~/components/session-memory-dialog";
import { SessionSecretsDialog } from "~/components/session-secrets-dialog";
import { SessionSettingsDialog } from "~/components/session-settings-dialog";
import { SessionTreeDialog } from "~/components/session-tree-dialog";
import {
  ArrowLeftIcon,
  BrainIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CopyIcon,
  GitBranchIcon,
  KeyIcon,
  MenuIcon,
  MessageIcon,
  PencilIcon,
  PlusIcon,
  ResetIcon,
  SendIcon,
  SettingsIcon,
  SlidersIcon,
  SparklesIcon,
  TrashIcon,
  UserIcon,
  XIcon,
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
  deleteSessionMessage,
  editSessionMessage,
  fetchSecrets,
  fetchSession,
  impersonateSession,
  newSession,
  regenerateSessionMessage,
  sendSessionMessage,
  setActiveMessage,
  updateSession,
  type ChatAttachment,
  type SessionDetail,
  type SessionMessage,
} from "~/lib/content";
import { activePathOf, siblingInfoMap } from "~/lib/session-tree";
import { useAuth } from "~/lib/auth";
import { copyText } from "~/lib/clipboard";
import { substituteMacros, type MacroContext } from "~/lib/macros";
import { loadPersonas, personas } from "~/lib/personas";
import { profilePreferences } from "~/lib/profile-preferences";
import { uploadFiles } from "~/lib/uploadthing";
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

/** Short clock time shown next to a message's speaker name. */
function messageTime(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

const DRAFT_PREFIX = "charia-session-draft:";

/** Restore the unsent message text for this session, like SillyTavern's input restore. */
function readSessionDraft(sessionId: string): string {
  if (!sessionId) return "";
  try {
    return window.localStorage.getItem(DRAFT_PREFIX + sessionId) ?? "";
  } catch {
    return "";
  }
}

function writeSessionDraft(sessionId: string, value: string): void {
  if (!sessionId) return;
  try {
    if (value.trim()) {
      window.localStorage.setItem(DRAFT_PREFIX + sessionId, value);
    } else {
      window.localStorage.removeItem(DRAFT_PREFIX + sessionId);
    }
  } catch {
    // Draft persistence is best-effort.
  }
}

interface SlashCommand {
  name: string;
  label: string;
  run: () => void;
}

interface PendingAttachment {
  file: File;
  previewUrl: string | null;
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
  const auth = useAuth();
  const sessionId = () => (params.session_id ?? "").trim();

  const [session, setSession] = createSignal<SessionDetail | null>(null);
  const [messages, setMessages] = createSignal<SessionMessage[]>([]);
  const [draft, setDraft] = createSignal("");
  const [settingsOpen, setSettingsOpen] = createSignal(false);
  const [secretsOpen, setSecretsOpen] = createSignal(false);
  const [sessionSettingsOpen, setSessionSettingsOpen] = createSignal(false);
  const [memoryOpen, setMemoryOpen] = createSignal(false);
  const [treeOpen, setTreeOpen] = createSignal(false);
  const [allSessionsOpen, setAllSessionsOpen] = createSignal(false);
  const [creatingNew, setCreatingNew] = createSignal(false);
  const [switching, setSwitching] = createSignal(false);
  const [loading, setLoading] = createSignal(true);
  const [sending, setSending] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  const [editingId, setEditingId] = createSignal<string | null>(null);
  const [editText, setEditText] = createSignal("");
  const [messageBusy, setMessageBusy] = createSignal<string | null>(null);
  const [pendingDelete, setPendingDelete] = createSignal<SessionMessage | null>(
    null,
  );
  const [hasProviderKey, setHasProviderKey] = createSignal<boolean | null>(null);
  const [commandIndex, setCommandIndex] = createSignal(0);
  const [draftReady, setDraftReady] = createSignal(false);
  const [pendingAttachments, setPendingAttachments] = createSignal<
    PendingAttachment[]
  >([]);
  const [impersonating, setImpersonating] = createSignal(false);
  const [personaBusy, setPersonaBusy] = createSignal(false);
  let endEl: HTMLDivElement | undefined;
  let attachmentInput: HTMLInputElement | undefined;
  let loadSeq = 0;

  const transcript = () =>
    activePathOf(messages(), session()?.activeLeafId ?? null);
  const siblings = () => siblingInfoMap(messages());

  const clearPendingAttachments = () => {
    for (const item of pendingAttachments()) {
      if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
    }
    setPendingAttachments([]);
    if (attachmentInput) attachmentInput.value = "";
  };

  const pickAttachments = (event: Event) => {
    const input = event.currentTarget as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    input.value = "";
    if (files.length === 0) return;
    const room = Math.max(0, 4 - pendingAttachments().length);
    setPendingAttachments((current) => [
      ...current,
      ...files.slice(0, room).map((file) => ({
        file,
        previewUrl: file.type.startsWith("image/")
          ? URL.createObjectURL(file)
          : null,
      })),
    ]);
  };

  const removePendingAttachment = (index: number) => {
    setPendingAttachments((current) => {
      const target = current[index];
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return current.filter((_, itemIndex) => itemIndex !== index);
    });
  };

  createEffect(
    () => sessionId(),
    (id) => {
      const seq = ++loadSeq;
      setSession(null);
      setMessages([]);
      setDraft("");
      setDraftReady(false);
      clearPendingAttachments();
      setError(null);
      setEditingId(null);
      setPendingDelete(null);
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
          setDraft(readSessionDraft(loaded.id));
          setDraftReady(true);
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
    () => auth.user()?.email,
    (email) => {
      if (email) {
        void loadPersonas(email).catch(() => undefined);
      }
    },
  );

  createEffect(
    () => sessionId(),
    (id) => {
      if (!id) return;
      void fetchSecrets()
        .then((secrets) =>
          setHasProviderKey(
            Boolean(secrets.deepseek.configured || secrets.openrouter.configured),
          ),
        )
        .catch(() => setHasProviderKey(null));
    },
  );

  createEffect(
    () => [sessionId(), draft()] as const,
    ([id, value]) => {
      if (!id || !draftReady()) return;
      writeSessionDraft(id, value);
    },
  );

  createEffect(
    () =>
      loading()
        ? "loading"
        : `${session()?.activeLeafId ?? ""}:${transcript().length}:${messages().length}`,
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
    const files = pendingAttachments();
    if ((!content && files.length === 0) || sending() || !session()) return;
    if (files.length === 0 && content.startsWith("/") && !/\s/.test(content)) {
      const match = slashCommands().find(
        (command) => command.name === content.toLowerCase(),
      );
      if (match) {
        event.preventDefault();
        runSlashCommand(match);
        return;
      }
    }
    setSending(true);
    setError(null);
    try {
      let attachments: ChatAttachment[] = [];
      if (files.length > 0) {
        const uploaded = await uploadFiles("chatAttachment", {
          files: files.map((item) => item.file),
        });
        attachments = uploaded.map((file, index) => ({
          url: file.ufsUrl,
          name: files[index]?.file.name ?? file.name,
          type: files[index]?.file.type || "application/octet-stream",
          size: files[index]?.file.size,
          key: file.key,
        }));
      }
      const result = await sendSessionMessage(
        sessionId(),
        content,
        attachments,
      );
      setSession(result.session);
      setMessages(result.session.messages);
      setDraft("");
      clearPendingAttachments();
      if (result.generationError) setError(result.generationError);
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Could not send the message.",
      );
    } finally {
      setSending(false);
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

  const startNewSession = async () => {
    if (creatingNew() || !session()) return;
    setCreatingNew(true);
    setError(null);
    try {
      const created = await newSession(
        sessionId(),
        profilePreferences().preferredLanguage || undefined,
      );
      navigate(`/sessions/${encodeURIComponent(created.session.id)}`);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Could not start a new session.",
      );
    } finally {
      setCreatingNew(false);
    }
  };

  const goToMessage = async (
    messageId: string,
    target: "branch" | "message",
  ) => {
    if (switching() || !session()) return;
    setSwitching(true);
    setError(null);
    try {
      const updated = await setActiveMessage(sessionId(), messageId, target);
      setSession(updated);
      setMessages(updated.messages);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Could not switch branches.",
      );
    } finally {
      setSwitching(false);
    }
  };

  const startEdit = (message: SessionMessage) => {
    setEditingId(message.id);
    setEditText(message.content);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditText("");
  };

  const saveEdit = async (messageId: string) => {
    const content = editText().trim();
    if (!content || messageBusy()) return;
    setMessageBusy(messageId);
    setError(null);
    try {
      const updated = await editSessionMessage(
        sessionId(),
        messageId,
        content,
      );
      setSession(updated);
      setMessages(updated.messages);
      cancelEdit();
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Could not save the message.",
      );
    } finally {
      setMessageBusy(null);
    }
  };

  const removeMessage = async (messageId: string) => {
    setMessageBusy(messageId);
    setError(null);
    try {
      const updated = await deleteSessionMessage(sessionId(), messageId);
      setSession(updated);
      setMessages(updated.messages);
      setPendingDelete(null);
      if (editingId() === messageId) cancelEdit();
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Could not delete the message.",
      );
      throw caught instanceof Error
        ? caught
        : new Error("Could not delete the message.");
    } finally {
      setMessageBusy(null);
    }
  };

  const regenerate = async (messageId: string) => {
    if (messageBusy() || switching()) return;
    setMessageBusy(messageId);
    setError(null);
    try {
      const updated = await regenerateSessionMessage(sessionId(), messageId);
      setSession(updated);
      setMessages(updated.messages);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Could not regenerate the reply.",
      );
    } finally {
      setMessageBusy(null);
    }
  };

  const retryLastReply = () => {
    const list = transcript();
    for (let index = list.length - 1; index >= 0; index -= 1) {
      const item = list[index];
      if (item && item.role !== "user") {
        void regenerate(item.id);
        return;
      }
    }
    setError("There is no reply to regenerate yet.");
  };

  const slashCommands = (): SlashCommand[] => [
    { name: "/help", label: "List chat commands", run: () => setDraft("/") },
    {
      name: "/new",
      label: "Start a new session with this bot",
      run: () => void startNewSession(),
    },
    { name: "/retry", label: "Regenerate the last reply", run: retryLastReply },
    {
      name: "/sessions",
      label: "Open all sessions for this bot",
      run: () => setAllSessionsOpen(true),
    },
    { name: "/tree", label: "Open the session tree", run: () => setTreeOpen(true) },
    {
      name: "/memory",
      label: "Open session memory",
      run: () => setMemoryOpen(true),
    },
    {
      name: "/settings",
      label: "Open session settings",
      run: () => setSessionSettingsOpen(true),
    },
    { name: "/bot", label: "Open bot settings", run: () => setSettingsOpen(true) },
    {
      name: "/secrets",
      label: "Manage AI provider keys",
      run: () => setSecretsOpen(true),
    },
    { name: "/clear", label: "Clear the message input", run: () => setDraft("") },
  ];

  const commandQuery = () => {
    const text = draft();
    if (!text.startsWith("/") || /\s/.test(text)) return null;
    return text.slice(1).toLowerCase();
  };

  const commandMatches = () => {
    const query = commandQuery();
    if (query === null) return [];
    return slashCommands().filter((command) =>
      command.name.slice(1).startsWith(query),
    );
  };

  const activeCommandIndex = () => {
    const matches = commandMatches();
    return Math.min(
      Math.max(commandIndex(), 0),
      Math.max(matches.length - 1, 0),
    );
  };

  const runSlashCommand = (command: SlashCommand) => {
    setCommandIndex(0);
    setDraft("");
    command.run();
  };

  const changePersona = async (value: unknown) => {
    const current = session();
    if (!current || personaBusy()) return;
    const nextId = value === "__none__" ? null : String(value);
    if ((current.settings.personaId ?? null) === nextId) return;
    setPersonaBusy(true);
    setError(null);
    try {
      const updated = await updateSession(sessionId(), {
        settings: {
          title: current.settings.title,
          language: current.settings.language,
          personaId: nextId,
        },
      });
      setSession(updated);
      setMessages(updated.messages);
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Could not change persona.",
      );
    } finally {
      setPersonaBusy(false);
    }
  };

  const impersonate = async () => {
    if (impersonating() || !session()) return;
    setImpersonating(true);
    setError(null);
    try {
      const text = await impersonateSession(sessionId());
      setDraft(text);
      setCommandIndex(0);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Could not generate a persona message.",
      );
    } finally {
      setImpersonating(false);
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
            const persona = () => {
              const id = current().settings.personaId;
              if (!id) return null;
              return personas().find((entry) => entry.id === id) ?? null;
            };
            const macroUserName = () =>
              persona()?.name?.trim() ||
              auth.user()?.displayName?.trim() ||
              auth.user()?.username?.trim() ||
              "User";
            const macroContext = (): MacroContext => ({
              user: macroUserName(),
              persona: persona()?.name,
              char: speaker(),
              description:
                current().botOverrides?.description ??
                snapshot()?.description ??
                "",
              scenario:
                current().botOverrides?.scenario ?? snapshot()?.scenario ?? "",
            });
            const languages = () => {
              const snap = snapshot();
              if (!snap) return [];
              const greetings = snap.greetings ?? {};
              const ordered = [
                ...new Set([...(snap.languages ?? []), ...Object.keys(greetings)]),
              ];
              return ordered.filter((language) =>
                (greetings[language]?.greetings ?? []).some((greeting) =>
                  greeting?.text?.trim(),
                ),
              );
            };

            const runMenu = (value: unknown) => {
              if (value === "secrets") setSecretsOpen(true);
              else if (value === "bot") setSettingsOpen(true);
              else if (value === "session") setSessionSettingsOpen(true);
              else if (value === "memory") setMemoryOpen(true);
              else if (value === "new") void startNewSession();
              else if (value === "sessions") setAllSessionsOpen(true);
              else if (value === "tree") setTreeOpen(true);
            };

            return (
              <>
                <header class="border-border bg-background shrink-0 border-b">
                  <div class="mx-auto flex w-full max-w-5xl items-center justify-between gap-2 px-3 py-2">
                    <a
                      href={botHref()}
                      class="text-muted-foreground hover:bg-muted hover:text-foreground inline-flex shrink-0 items-center rounded-lg p-2 transition-colors"
                      title={`Back to ${bot().name}`}
                      aria-label={`Back to ${bot().name}`}
                    >
                      <ArrowLeftIcon class="size-5" />
                    </a>

                    <div class="flex min-w-0 flex-1 items-center gap-2">
                      <Avatar class="size-8 shrink-0">
                        <Show when={bot().avatarUrl}>
                          {(src) => <AvatarImage src={src() ?? ""} alt="" />}
                        </Show>
                        <AvatarFallback>{getInitials(bot().name)}</AvatarFallback>
                      </Avatar>
                      <span class="text-foreground/90 min-w-0 truncate text-sm font-medium">
                        {bot().name}
                      </span>
                    </div>

                    <div class="flex items-center gap-1.5">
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
                        <DropdownMenuContent align="end" class="w-52">
                          <DropdownMenuItem value="secrets">
                            <KeyIcon />
                            Secrets
                          </DropdownMenuItem>
                          <DropdownMenuItem value="bot">
                            <SlidersIcon />
                            Bot settings
                          </DropdownMenuItem>
                          <DropdownMenuItem value="session">
                            <SettingsIcon />
                            Session settings
                          </DropdownMenuItem>
                          <DropdownMenuItem value="memory">
                            <BrainIcon />
                            Session memory
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            value="new"
                            disabled={creatingNew()}
                          >
                            <PlusIcon />
                            New session
                          </DropdownMenuItem>
                          <DropdownMenuItem value="sessions">
                            <MessageIcon />
                            All sessions
                          </DropdownMenuItem>
                          <DropdownMenuItem value="tree">
                            <GitBranchIcon />
                            Session tree view
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </div>
                </header>

                <main class="min-h-0 flex-1 overflow-y-auto">
                  <div class="mx-auto flex w-full max-w-5xl flex-col gap-3 px-3 py-4 sm:px-4">
                    <p class="text-muted-foreground text-center text-[11px]">
                      All replies are a work of fiction, generated by AI.
                    </p>

                    <Show
                      when={transcript().length > 0}
                      fallback={
                        <p class="text-muted-foreground py-16 text-center text-sm">
                          No messages yet. Say hello to {speaker()}.
                        </p>
                      }
                    >
                      <For each={transcript()}>
                        {(message) => {
                          const isUser = message.role === "user";
                          const branch = () => siblings().get(message.id);
                          const hasBranches = () => (branch()?.count ?? 0) > 1;
                          return (
                            <article
                              class={cn(
                                "border-border bg-card/80 rounded-xl border px-3 py-2.5 shadow-sm transition-colors hover:border-foreground/20",
                                isUser && "bg-card/50",
                              )}
                            >
                              <div class="flex gap-3">
                                <Avatar class="mt-0.5 size-10 shrink-0 rounded-xl ring-1 ring-border after:rounded-xl">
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

                                <div class="min-w-0 flex-1 space-y-1.5">
                                  <div class="flex items-center gap-2">
                                    <span
                                      class={cn(
                                        "min-w-0 truncate text-sm font-semibold",
                                        isUser
                                          ? "text-muted-foreground"
                                          : "text-primary",
                                      )}
                                    >
                                      {isUser ? "You" : speaker()}
                                    </span>
                                    <span class="text-muted-foreground shrink-0 text-[11px] tabular-nums">
                                      {messageTime(message.createdAt)}
                                    </span>
                                    <div class="ml-auto flex shrink-0 items-center gap-1">
                                    <Show when={hasBranches()}>
                                      <span class="text-muted-foreground mr-0.5 text-xs tabular-nums">
                                        {(branch()?.index ?? 0) + 1} /{" "}
                                        {branch()?.count ?? 1}
                                      </span>
                                    </Show>
                                    <Show when={hasBranches()}>
                                      <button
                                        type="button"
                                        class="text-muted-foreground hover:bg-muted hover:text-foreground grid size-6 cursor-pointer place-items-center rounded-full transition-colors disabled:pointer-events-none disabled:opacity-30"
                                        aria-label="Previous variation"
                                        title="Previous variation"
                                        disabled={switching() || !branch()?.prevId}
                                        onClick={() => {
                                          const id = branch()?.prevId;
                                          if (id) void goToMessage(id, "branch");
                                        }}
                                      >
                                        <ChevronLeftIcon class="size-4" />
                                      </button>
                                      <button
                                        type="button"
                                        class="text-muted-foreground hover:bg-muted hover:text-foreground grid size-6 cursor-pointer place-items-center rounded-full transition-colors disabled:pointer-events-none disabled:opacity-30"
                                        aria-label="Next variation"
                                        title="Next variation"
                                        disabled={switching() || !branch()?.nextId}
                                        onClick={() => {
                                          const id = branch()?.nextId;
                                          if (id) void goToMessage(id, "branch");
                                        }}
                                      >
                                        <ChevronRightIcon class="size-4" />
                                      </button>
                                    </Show>
                                    <Show when={editingId() !== message.id}>
                                      <Show when={!isUser}>
                                        <button
                                          type="button"
                                          class="text-muted-foreground hover:bg-muted hover:text-foreground grid size-6 cursor-pointer place-items-center rounded-md transition-colors disabled:pointer-events-none disabled:opacity-30"
                                          aria-label="Regenerate reply"
                                          title="Regenerate reply"
                                          disabled={messageBusy() !== null || switching()}
                                          onClick={() => void regenerate(message.id)}
                                        >
                                          <ResetIcon
                                            class={cn(
                                              "size-3.5",
                                              messageBusy() === message.id &&
                                                "animate-spin",
                                            )}
                                          />
                                        </button>
                                      </Show>
                                      <button
                                        type="button"
                                        class="text-muted-foreground hover:bg-muted hover:text-foreground grid size-6 cursor-pointer place-items-center rounded-md transition-colors disabled:pointer-events-none disabled:opacity-30"
                                        aria-label="Edit message"
                                        title="Edit message"
                                        disabled={messageBusy() !== null}
                                        onClick={() => startEdit(message)}
                                      >
                                        <PencilIcon class="size-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        class="text-muted-foreground hover:bg-muted hover:text-foreground grid size-6 cursor-pointer place-items-center rounded-md transition-colors disabled:pointer-events-none disabled:opacity-30"
                                        aria-label="Copy message"
                                        title="Copy message"
                                        onClick={() => {
                                          void copyText(
                                            substituteMacros(
                                              message.content,
                                              macroContext(),
                                            ),
                                          ).catch(() => undefined);
                                        }}
                                      >
                                        <CopyIcon class="size-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        class="text-muted-foreground hover:bg-muted hover:text-destructive grid size-6 cursor-pointer place-items-center rounded-md transition-colors disabled:pointer-events-none disabled:opacity-30"
                                        aria-label="Delete message"
                                        title="Delete message"
                                        disabled={messageBusy() !== null}
                                        onClick={() => setPendingDelete(message)}
                                      >
                                        <TrashIcon class="size-3.5" />
                                      </button>
                                    </Show>
                                  </div>
                                </div>

                                  <div>
                                    <Show
                                      when={editingId() === message.id}
                                      fallback={
                                        <div class="space-y-2">
                                          <Show
                                            when={
                                              message.attachments &&
                                              message.attachments.length > 0
                                            }
                                          >
                                            <div class="flex flex-wrap gap-2">
                                              <For
                                                each={
                                                  message.attachments ?? []
                                                }
                                              >
                                                {(attachment) => (
                                                  <Show
                                                    when={attachment.type.startsWith(
                                                      "image/",
                                                    )}
                                                    fallback={
                                                      <a
                                                        href={attachment.url}
                                                        target="_blank"
                                                        rel="noreferrer"
                                                        class="border-border bg-muted/40 hover:bg-muted inline-flex max-w-60 items-center gap-1.5 rounded-lg border px-2 py-1 text-xs transition-colors"
                                                      >
                                                        <span class="truncate">
                                                          {attachment.name}
                                                        </span>
                                                      </a>
                                                    }
                                                  >
                                                    <a
                                                      href={attachment.url}
                                                      target="_blank"
                                                      rel="noreferrer"
                                                      class="block"
                                                    >
                                                      <img
                                                        src={attachment.url}
                                                        alt={attachment.name}
                                                        loading="lazy"
                                                        class="border-border max-h-56 max-w-full rounded-lg border object-cover"
                                                      />
                                                    </a>
                                                  </Show>
                                                )}
                                              </For>
                                            </div>
                                          </Show>
                                          <Show when={message.content.trim()}>
                                            <div class="text-[15px] leading-relaxed whitespace-pre-line">
                                              <MessageText
                                                text={substituteMacros(
                                                  message.content,
                                                  macroContext(),
                                                )}
                                              />
                                            </div>
                                          </Show>
                                        </div>
                                      }
                                    >
                                    <div class="space-y-2">
                                      <Textarea
                                        value={editText()}
                                        rows={4}
                                        class="min-h-24 w-full text-[15px] leading-relaxed"
                                        aria-label="Edit message"
                                        onInput={(event) =>
                                          setEditText(event.currentTarget.value)
                                        }
                                      />
                                      <div class="flex justify-end gap-2">
                                        <Button
                                          type="button"
                                          variant="outline"
                                          size="sm"
                                          disabled={messageBusy() === message.id}
                                          onClick={cancelEdit}
                                        >
                                          Cancel
                                        </Button>
                                        <Button
                                          type="button"
                                          size="sm"
                                          disabled={
                                            messageBusy() === message.id ||
                                            !editText().trim()
                                          }
                                          onClick={() => void saveEdit(message.id)}
                                        >
                                          {messageBusy() === message.id
                                            ? "Saving…"
                                            : "Save"}
                                        </Button>
                                      </div>
                                    </div>
                                    </Show>
                                  </div>
                                </div>
                              </div>
                            </article>
                          );
                        }}
                      </For>
                    </Show>
                    <Show when={sending()}>
                      <div class="text-muted-foreground flex items-center gap-2 px-1 text-sm">
                        <Spinner class="size-4" />
                        {speaker()} is writing…
                      </div>
                    </Show>
                    <div ref={endEl} />
                  </div>
                </main>

                <div class="relative shrink-0 px-3 pb-3 sm:px-4">
                  <Show when={commandMatches().length > 0}>
                    <div
                      class="border-border bg-popover text-popover-foreground absolute bottom-full left-1/2 z-30 mb-2 w-[min(100%-1.5rem,30rem)] -translate-x-1/2 overflow-hidden rounded-xl border p-1 shadow-lg"
                      role="listbox"
                      aria-label="Chat commands"
                    >
                      <For each={commandMatches()}>
                        {(command, index) => (
                          <button
                            type="button"
                            role="option"
                            aria-selected={
                              index() === activeCommandIndex() ? "true" : "false"
                            }
                            class={cn(
                              "flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm transition-colors",
                              index() === activeCommandIndex()
                                ? "bg-accent text-accent-foreground"
                                : "hover:bg-muted",
                            )}
                            onMouseEnter={() => setCommandIndex(index())}
                            onClick={() => runSlashCommand(command)}
                          >
                            <span class="font-mono text-xs font-medium">
                              {command.name}
                            </span>
                            <span class="text-muted-foreground truncate text-xs">
                              {command.label}
                            </span>
                          </button>
                        )}
                      </For>
                    </div>
                  </Show>

                  <Show when={error()}>
                    {(message) => (
                      <p class="text-destructive mb-2 text-center text-sm">
                        {message()}
                      </p>
                    )}
                  </Show>

                  <form
                    onSubmit={submit}
                    class="border-border bg-card mx-auto w-full max-w-5xl rounded-2xl border p-2.5 shadow-sm transition-colors focus-within:border-ring/60 focus-within:ring-2 focus-within:ring-ring/25"
                  >
                    <label class="sr-only" for="session-message">
                      Message {speaker()}
                    </label>

                    <Show when={pendingAttachments().length > 0}>
                      <div class="mb-2 flex flex-wrap gap-2">
                        <For each={pendingAttachments()}>
                          {(item, index) => (
                            <div class="border-border bg-muted/40 relative flex items-center gap-2 rounded-lg border p-1.5 pr-7 text-xs">
                              <Show
                                when={item.previewUrl}
                                fallback={
                                  <span class="max-w-40 truncate px-1">
                                    {item.file.name}
                                  </span>
                                }
                              >
                                {(src) => (
                                  <img
                                    src={src()}
                                    alt=""
                                    class="size-12 rounded object-cover"
                                  />
                                )}
                              </Show>
                              <Show when={item.previewUrl}>
                                <span class="max-w-28 truncate">
                                  {item.file.name}
                                </span>
                              </Show>
                              <button
                                type="button"
                                class="text-muted-foreground hover:bg-muted hover:text-foreground absolute top-1 right-1 grid size-5 cursor-pointer place-items-center rounded-full"
                                aria-label={`Remove ${item.file.name}`}
                                title="Remove attachment"
                                onClick={() => removePendingAttachment(index())}
                              >
                                <XIcon class="size-3" />
                              </button>
                            </div>
                          )}
                        </For>
                      </div>
                    </Show>

                    <Textarea
                      id="session-message"
                      value={draft()}
                      rows={1}
                      class="max-h-[50dvh] min-h-12 w-full resize-none border-0 bg-transparent px-1.5 pt-1 text-[15px] leading-relaxed [field-sizing:content] focus-visible:ring-0 dark:bg-transparent"
                      placeholder={
                        hasProviderKey() === false
                          ? "Add a DeepSeek or OpenRouter key in Secrets to get replies"
                          : `Ask ${speaker()} anything`
                      }
                      title="Type / for chat commands; Enter makes a new line"
                      onInput={(event) => {
                        setDraft(event.currentTarget.value);
                        setCommandIndex(0);
                      }}
                      onKeyDown={(event) => {
                        if (commandMatches().length > 0) {
                          if (event.key === "ArrowDown") {
                            event.preventDefault();
                            setCommandIndex(
                              (current) =>
                                (current + 1) % commandMatches().length,
                            );
                            return;
                          }
                          if (event.key === "ArrowUp") {
                            event.preventDefault();
                            setCommandIndex(
                              (current) =>
                                (current - 1 + commandMatches().length) %
                                commandMatches().length,
                            );
                            return;
                          }
                          if (event.key === "Tab" || event.key === "Enter") {
                            event.preventDefault();
                            const command =
                              commandMatches()[activeCommandIndex()];
                            if (command) runSlashCommand(command);
                            return;
                          }
                          if (event.key === "Escape") {
                            event.preventDefault();
                            setDraft("");
                            return;
                          }
                        }
                      }}
                    />

                    <div class="mt-1 flex items-center gap-1">
                      <input
                        ref={attachmentInput}
                        type="file"
                        multiple
                        accept="image/*,.pdf,.txt,.md,text/plain,application/pdf"
                        class="sr-only"
                        onChange={pickAttachments}
                      />
                      <button
                        type="button"
                        class="text-muted-foreground hover:bg-muted hover:text-foreground grid size-9 cursor-pointer place-items-center rounded-full transition-colors"
                        aria-label="Add files or photos"
                        title="Add files or photos"
                        onClick={() => attachmentInput?.click()}
                      >
                        <PlusIcon class="size-5" />
                      </button>

                      <DropdownMenu
                        onAction={(value) => void changePersona(value)}
                      >
                        <DropdownMenuTrigger
                          render={(partProps) => (
                            <button
                              {...partProps}
                              type="button"
                              class="text-foreground/90 hover:bg-muted inline-flex h-9 max-w-48 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-sm font-medium transition-colors disabled:opacity-50"
                              disabled={personaBusy()}
                              aria-label="Choose persona"
                              title="Persona for this session"
                            >
                              <span class="truncate">
                                {persona()?.name ??
                                  (current().settings.personaId
                                    ? "Persona"
                                    : "No persona")}
                              </span>
                              <ChevronDownIcon class="text-muted-foreground size-3.5 shrink-0" />
                            </button>
                          )}
                        />
                        <DropdownMenuContent align="start" class="w-56">
                          <DropdownMenuItem value="__none__">
                            <span class="truncate">No persona</span>
                          </DropdownMenuItem>
                          <For each={personas()}>
                            {(entry) => (
                              <DropdownMenuItem value={entry.id}>
                                <span class="truncate">
                                  {entry.name}
                                  {entry.isDefault ? " (default)" : ""}
                                </span>
                              </DropdownMenuItem>
                            )}
                          </For>
                        </DropdownMenuContent>
                      </DropdownMenu>

                      <button
                        type="button"
                        class="text-muted-foreground hover:bg-muted hover:text-foreground grid size-9 cursor-pointer place-items-center rounded-full transition-colors disabled:opacity-50"
                        aria-label="Generate persona impersonation"
                        title="Write a message as your persona"
                        disabled={impersonating() || sending()}
                        onClick={() => void impersonate()}
                      >
                        <Show
                          when={impersonating()}
                          fallback={<SparklesIcon class="size-4" />}
                        >
                          <Spinner class="size-4" />
                        </Show>
                      </button>

                      <span class="flex-1" />

                      <Button
                        type="submit"
                        size="icon"
                        class="size-10 shrink-0 rounded-full"
                        disabled={
                          sending() ||
                          impersonating() ||
                          (!draft().trim() &&
                            pendingAttachments().length === 0)
                        }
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
                  language={current().settings.language ?? null}
                  memorySummary={current().memory?.summary ?? null}
                  onUpdated={(updated) => {
                    setSession(updated);
                    setMessages(updated.messages);
                  }}
                />

                <SessionSecretsDialog
                  open={secretsOpen()}
                  onOpenChange={setSecretsOpen}
                />

                <SessionSettingsDialog
                  open={sessionSettingsOpen()}
                  onOpenChange={setSessionSettingsOpen}
                  sessionId={sessionId()}
                  settings={current().settings}
                  languages={languages()}
                  onUpdated={(updated) => {
                    setSession(updated);
                    setMessages(updated.messages);
                  }}
                  onArchive={() => {
                    setSessionSettingsOpen(false);
                    void archive();
                  }}
                />

                <SessionMemoryDialog
                  open={memoryOpen()}
                  onOpenChange={setMemoryOpen}
                  sessionId={sessionId()}
                  memory={current().memory}
                  messageCount={transcript().length}
                  onUpdated={(updated) => {
                    setSession(updated);
                    setMessages(updated.messages);
                  }}
                />

                <AllSessionsDialog
                  open={allSessionsOpen()}
                  onOpenChange={setAllSessionsOpen}
                  currentSessionId={sessionId()}
                  botId={bot().id}
                  botName={bot().name}
                  onDeleted={(id) => {
                    if (id === sessionId()) {
                      setAllSessionsOpen(false);
                      navigate("/my_sessions");
                    }
                  }}
                />

                <SessionTreeDialog
                  open={treeOpen()}
                  onOpenChange={setTreeOpen}
                  messages={messages()}
                  activeLeafId={current().activeLeafId}
                  botName={speaker()}
                  botAvatarUrl={bot().avatarUrl}
                  botInitials={getInitials(speaker())}
                  onJump={(messageId) => {
                    setTreeOpen(false);
                    void goToMessage(messageId, "message");
                  }}
                />

                <ConfirmDialog
                  open={pendingDelete() !== null}
                  onOpenChange={(open) => {
                    if (!open) setPendingDelete(null);
                  }}
                  title="Delete this message?"
                  description="This message and any replies that follow it will be permanently removed."
                  confirmLabel="Delete message"
                  onConfirm={async () => {
                    const target = pendingDelete();
                    if (target) await removeMessage(target.id);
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
