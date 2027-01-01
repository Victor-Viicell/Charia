import { useNavigate, useParams } from "@solidjs/router";
import {
  For,
  Show,
  createEffect,
  createMemo,
  createSignal,
  onCleanup,
} from "solid-js";

import { AllSessionsDialog } from "~/components/all-sessions-dialog";
import { byokConfigured, loadByok } from "~/lib/byok";
import { BotSettingsDialog } from "~/components/bot-settings-dialog";
import { InkWellPanel } from "~/components/ink-well";
import { ConfirmDialog } from "~/components/confirm-dialog";
import { getInitials } from "~/components/layout/app-shell";
import { PersonasDialog } from "~/components/personas-dialog";
import { PinnedMessagesDialog } from "~/components/pinned-messages-dialog";
import { RichText } from "~/components/rich-text";
import { SessionMemoryDialog } from "~/components/session-memory-dialog";
import { SessionSecretsDialog } from "~/components/session-secrets-dialog";
import { SessionSettingsDialog } from "~/components/session-settings-dialog";
import { SessionTreeDialog } from "~/components/session-tree-dialog";
import { TranslatorsDialog } from "~/components/translators-dialog";
import { UpgradeDialog } from "~/components/upgrade-dialog";
import {
  ArrowLeftIcon,
  BrainIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CopyIcon,
  GitBranchIcon,
  KeyIcon,
  LanguagesIcon,
  MenuIcon,
  MessageIcon,
  MoreHorizontalIcon,
  PencilIcon,
  PinIcon,
  PlusIcon,
  ResetIcon,
  SendIcon,
  SettingsIcon,
  SlidersIcon,
  SparklesIcon,
  SquareIcon,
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
  forkSession,
  impersonateSessionStream,
  newSession,
  regenerateSessionMessage,
  sendSessionMessageStream,
  setActiveMessage,
  setMessagePinned,
  translateFieldTextStream,
  updateSession,
  type ChatAttachment,
  type SessionDetail,
  type SessionMessage,
} from "~/lib/content";
import { activePathOf, siblingInfoMap } from "~/lib/session-tree";
import { useAuth } from "~/lib/auth";
import { copyText } from "~/lib/clipboard";
import { substituteMacros, type MacroContext } from "~/lib/macros";
import { refreshInk } from "~/lib/ink-store";
import { getInkTierConfig } from "~/lib/ink";
import { loadPersonas, personas } from "~/lib/personas";
import { loadTranslators, translators } from "~/lib/translators";
import { profilePreferences } from "~/lib/profile-preferences";
import {
  applyTheme,
  isThemeName,
  useTheme,
  type ThemeName,
} from "~/lib/theme";
import {
  applyGenerationCooldown,
  cooldownRemainingSeconds,
  formatCooldown,
} from "~/lib/generation-cooldown";
import { uploadFiles } from "~/lib/uploadthing";
import { upgradePromptFor, type UpgradePrompt } from "~/lib/upgrade";
import { shouldBlurNsfw } from "~/lib/profile-preferences";
import { cn } from "~/lib/utils";

const DRAFT_PREFIX = "charia-session-draft:";
/** How many messages are mounted at once; older turns load in chunks. */
const MESSAGE_WINDOW = 40;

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
  const tierLimits = () => getInkTierConfig(auth.user()?.plan);
  const sessionId = () => (params.session_id ?? "").trim();

  const [session, setSession] = createSignal<SessionDetail | null>(null);
  const [messages, setMessages] = createSignal<SessionMessage[]>([]);
  const [draft, setDraft] = createSignal("");
  const [settingsOpen, setSettingsOpen] = createSignal(false);
  const [secretsOpen, setSecretsOpen] = createSignal(false);
  const [sessionSettingsOpen, setSessionSettingsOpen] = createSignal(false);
  const [personasOpen, setPersonasOpen] = createSignal(false);
  const [memoryOpen, setMemoryOpen] = createSignal(false);
  const [pinnedOpen, setPinnedOpen] = createSignal(false);
  const [treeOpen, setTreeOpen] = createSignal(false);
  const [allSessionsOpen, setAllSessionsOpen] = createSignal(false);
  const [creatingNew, setCreatingNew] = createSignal(false);
  const [switching, setSwitching] = createSignal(false);
  const [loading, setLoading] = createSignal(true);
  const [sending, setSending] = createSignal(false);
  const [streamingId, setStreamingId] = createSignal<string | null>(null);
  const [error, setError] = createSignal<string | null>(null);
  const [upgradePrompt, setUpgradePrompt] = createSignal<UpgradePrompt | null>(
    null,
  );

  /** Show the upgrade dialog for tier limits, cooldown for rate limits, else inline. */
  const showError = (caught: unknown, fallback: string) => {
    if (applyGenerationCooldown(caught)) return;
    const prompt = upgradePromptFor(caught);
    if (prompt) {
      setUpgradePrompt(prompt);
      return;
    }
    setError(caught instanceof Error ? caught.message : fallback);
  };
  const activeTheme = useTheme();
  const baseTheme = createMemo(() => activeTheme.theme());
  let appliedSessionTheme: string | null = null;
  let cleanupTheme: ThemeName | null = null;

  createEffect(
    () => ({
      themeName: session()?.settings.theme,
      fallbackTheme: baseTheme(),
    }),
    ({ themeName, fallbackTheme }) => {
      cleanupTheme = fallbackTheme;
      if (isThemeName(themeName)) {
        appliedSessionTheme = themeName;
        applyTheme(themeName);
      } else if (appliedSessionTheme) {
        appliedSessionTheme = null;
        applyTheme(fallbackTheme);
      }
    },
  );

  onCleanup(() => {
    if (appliedSessionTheme && cleanupTheme) applyTheme(cleanupTheme);
  });
  const [editingId, setEditingId] = createSignal<string | null>(null);
  const [editText, setEditText] = createSignal("");
  const [messageBusy, setMessageBusy] = createSignal<string | null>(null);
  const [pinBusy, setPinBusy] = createSignal<string | null>(null);
  const [forkingId, setForkingId] = createSignal<string | null>(null);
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
  const [translatorsOpen, setTranslatorsOpen] = createSignal(false);
  const [translatorBusy, setTranslatorBusy] = createSignal(false);
  const [translating, setTranslating] = createSignal(false);
  let endEl: HTMLDivElement | undefined;
  let attachmentInput: HTMLInputElement | undefined;
  let sendController: AbortController | null = null;
  let impersonateController: AbortController | null = null;
  let translateController: AbortController | null = null;
  let loadSeq = 0;

  const transcript = createMemo(() =>
    activePathOf(messages(), session()?.activeLeafId ?? null),
  );
  const siblings = createMemo(() => siblingInfoMap(messages()));
  const currentTranslator = () => {
    const id = session()?.settings.translatorId ?? null;
    if (!id) return null;
    return translators().find((entry) => entry.id === id) ?? null;
  };
  const [visibleCount, setVisibleCount] = createSignal(MESSAGE_WINDOW);
  const visibleTranscript = createMemo(() => {
    const path = transcript();
    if (path.length <= visibleCount()) return path;
    return path.slice(-visibleCount());
  });
  const hiddenMessageCount = () =>
    Math.max(0, transcript().length - visibleTranscript().length);

  const clearPendingAttachments = () => {
    setPendingAttachments((current) => {
      for (const item of current) {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
      }
      return [];
    });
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
      setUpgradePrompt(null);
      setEditingId(null);
      setPendingDelete(null);
      setVisibleCount(MESSAGE_WINDOW);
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
        void loadTranslators(email).catch(() => undefined);
        void refreshInk();
      }
    },
  );

  createEffect(
    () => sessionId(),
    (id) => {
      if (!id) return;
      void Promise.all([fetchSecrets(), loadByok()])
        .then(([secrets]) =>
          setHasProviderKey(
            Boolean(
              secrets.deepseek.configured ||
                secrets.openrouter.configured ||
                byokConfigured(),
            ),
          ),
        )
        .catch(() => setHasProviderKey(null));
    },
  );

  createEffect(
    () => [sessionId(), draft(), draftReady()] as const,
    ([id, value, ready]) => {
      if (!id || !ready) return;
      writeSessionDraft(id, value);
    },
  );

  createEffect(
    () => {
      if (loading()) return "loading";
      const path = transcript();
      const last = path[path.length - 1];
      return `${session()?.activeLeafId ?? ""}:${path.length}:${messages().length}:${last?.content.length ?? 0}`;
    },
    (key) => {
      if (key === "loading") return;
      window.requestAnimationFrame(() => {
        endEl?.scrollIntoView({ block: "end" });
      });
    },
  );

  const stopGenerating = () => {
    sendController?.abort();
  };

  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    const content = draft().trim();
    const files = pendingAttachments();
    // Empty input acts as "continue": the server asks the bot to reply from
    // the existing history without adding a user message.
    const isContinue = !content && files.length === 0;
    if (sending() || !session()) return;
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
    if (translating() || cooldownRemainingSeconds() > 0) return;
    const previousSession = session();
    const previousMessages = messages();
    const optimisticAttachments: ChatAttachment[] = files.map((item) => ({
      url: item.previewUrl ?? "",
      name: item.file.name,
      type: item.file.type || "application/octet-stream",
      size: item.file.size,
    }));
    const activePath = activePathOf(
      previousMessages,
      previousSession?.activeLeafId ?? null,
    );
    const optimisticId = `optimistic-${crypto.randomUUID()}`;
    const optimisticRow: SessionMessage = {
      id: optimisticId,
      parentId: activePath[activePath.length - 1]?.id ?? null,
      role: "user",
      content,
      attachments:
        optimisticAttachments.length > 0 ? optimisticAttachments : undefined,
      createdAt: Date.now(),
    };
    if (!isContinue) {
      setMessages([...previousMessages, optimisticRow]);
      if (previousSession) {
        setSession({ ...previousSession, activeLeafId: optimisticId });
      }
    }
    setDraft("");
    setSending(true);
    setError(null);
    const controller = new AbortController();
    sendController = controller;
    let metaReceived = false;
    let assistantStreamId: string | null = null;
    const targetSessionId = sessionId();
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
      const result = await sendSessionMessageStream(
        targetSessionId,
        content,
        attachments,
        { signal: controller.signal },
        {
          onMeta: (meta) => {
            metaReceived = true;
            assistantStreamId = meta.assistantId;
            if (meta.user) {
              const user = meta.user;
              setMessages((current) => {
                const replaced = current.map((message) =>
                  message.id === optimisticId
                    ? {
                        ...message,
                        id: user.id,
                        parentId: user.parentId,
                        attachments: user.attachments,
                        createdAt: user.createdAt,
                      }
                    : message,
                );
                return [
                  ...replaced,
                  {
                    id: meta.assistantId,
                    parentId: user.id,
                    role: "assistant" as const,
                    content: "",
                    createdAt: meta.assistantCreatedAt,
                  },
                ];
              });
            } else {
              setMessages((current) => [
                ...current,
                {
                  id: meta.assistantId,
                  parentId: meta.replyParentId ?? null,
                  role: "assistant" as const,
                  content: "",
                  createdAt: meta.assistantCreatedAt,
                },
              ]);
            }
            setSession((current) =>
              current ? { ...current, activeLeafId: meta.assistantId } : current,
            );
            setStreamingId(meta.assistantId);
            clearPendingAttachments();
          },
          onDelta: (text) => {
            const id = assistantStreamId;
            if (!id) return;
            setMessages((current) =>
              current.map((message) =>
                message.id === id
                  ? { ...message, content: message.content + text }
                  : message,
              ),
            );
          },
        },
      );
      setSession(result.session);
      setMessages(result.session.messages);
      setStreamingId(null);
      clearPendingAttachments();
      if (result.generationError) setError(result.generationError);
    } catch (caught) {
      const aborted =
        controller.signal.aborted ||
        (caught instanceof Error && caught.name === "AbortError");
      setStreamingId(null);
      if (aborted) {
        if (!metaReceived) {
          setSession(previousSession);
          setMessages(previousMessages);
          setDraft(content);
        } else {
          // The server saves whatever was streamed; reconcile after it finishes.
          window.setTimeout(() => {
            if (sending()) return;
            void fetchSession(targetSessionId)
              .then((updated) => {
                if (sending()) return;
                setSession(updated);
                setMessages(updated.messages);
              })
              .catch(() => undefined);
          }, 600);
        }
      } else if (!metaReceived && session()?.activeLeafId === optimisticId) {
        setSession(previousSession);
        setMessages(previousMessages);
        setDraft(content);
        showError(caught, "Could not send the message.");
      } else {
        if (metaReceived && assistantStreamId) {
          const placeholderId = assistantStreamId;
          setMessages((current) =>
            current.filter(
              (message) =>
                !(message.id === placeholderId && !message.content.trim()),
            ),
          );
        }
        showError(caught, "Could not send the message.");
      }
    } finally {
      if (sendController === controller) sendController = null;
      setSending(false);
      void refreshInk();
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
      showError(caught, "Could not start a new session.");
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

  const forkFromMessage = async (message: SessionMessage) => {
    if (forkingId() || creatingNew()) return;
    setForkingId(message.id);
    setError(null);
    try {
      const created = await forkSession(sessionId(), message.id);
      navigate(`/sessions/${encodeURIComponent(created.session.id)}`);
    } catch (caught) {
      showError(caught, "Could not fork this chat.");
    } finally {
      setForkingId(null);
    }
  };

  const togglePin = async (message: SessionMessage) => {
    if (pinBusy()) return;
    setPinBusy(message.id);
    setError(null);
    try {
      const updated = await setMessagePinned(
        sessionId(),
        message.id,
        !message.pinned,
      );
      setSession(updated);
      setMessages(updated.messages);
    } catch (caught) {
      showError(caught, "Could not update pinned messages.");
    } finally {
      setPinBusy(null);
    }
  };

  const regenerate = async (messageId: string) => {
    if (messageBusy() || switching() || cooldownRemainingSeconds() > 0) return;
    setMessageBusy(messageId);
    setError(null);
    try {
      const updated = await regenerateSessionMessage(sessionId(), messageId);
      setSession(updated);
      setMessages(updated.messages);
    } catch (caught) {
      showError(caught, "Could not regenerate the reply.");
    } finally {
      setMessageBusy(null);
      void refreshInk();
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
      name: "/pins",
      label: "Open pinned messages",
      run: () => setPinnedOpen(true),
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

  const changePersona = async (value: string | null) => {
    const current = session();
    if (!current || personaBusy()) return;
    const nextId = value;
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

  const changeTranslator = async (value: string | null) => {
    const current = session();
    if (!current || translatorBusy()) return;
    if ((current.settings.translatorId ?? null) === value) return;
    setTranslatorBusy(true);
    setError(null);
    try {
      const updated = await updateSession(sessionId(), {
        settings: { translatorId: value },
      });
      setSession(updated);
      setMessages(updated.messages);
    } catch (caught) {
      showError(caught, "Could not change translator.");
    } finally {
      setTranslatorBusy(false);
    }
  };

  const translateDraft = async () => {
    if (translating()) {
      translateController?.abort();
      return;
    }
    const translator = currentTranslator();
    const original = draft().trim();
    if (!translator || !original) return;
    setTranslating(true);
    setError(null);
    setCommandIndex(0);
    const abort = new AbortController();
    translateController = abort;
    let accumulated = "";
    try {
      const result = await translateFieldTextStream(
        { text: original, translatorId: translator.id, rich: true },
        { signal: abort.signal },
        {
          onDelta: (chunk) => {
            accumulated += chunk;
            setDraft(accumulated);
          },
        },
      );
      setDraft(result);
    } catch (caught) {
      if (!(caught instanceof Error && caught.name === "AbortError")) {
        setDraft(original);
        showError(caught, "Could not translate the message.");
      } else if (!accumulated) {
        setDraft(original);
      }
    } finally {
      if (translateController === abort) translateController = null;
      setTranslating(false);
      void refreshInk();
    }
  };

  const impersonate = async () => {
    if (impersonating()) {
      impersonateController?.abort();
      return;
    }
    if (!session() || sending() || cooldownRemainingSeconds() > 0) return;
    const guide = draft().trim();
    setImpersonating(true);
    setError(null);
    setDraft("");
    setCommandIndex(0);
    const abort = new AbortController();
    impersonateController = abort;
    let accumulated = "";
    try {
      const text = await impersonateSessionStream(
        sessionId(),
        { signal: abort.signal, ...(guide ? { guide } : {}) },
        {
          onDelta: (chunk) => {
            accumulated += chunk;
            setDraft(accumulated);
            setCommandIndex(0);
          },
        },
      );
      setDraft(text);
      setCommandIndex(0);
    } catch (caught) {
      if (!(caught instanceof Error && caught.name === "AbortError")) {
        showError(caught, "Could not generate a persona message.");
      }
    } finally {
      if (impersonateController === abort) impersonateController = null;
      setImpersonating(false);
      void refreshInk();
    }
  };

  const handleComposerMenu = (value: string) => {
    if (value === "impersonate") void impersonate();
    else if (value === "translate") void translateDraft();
    else if (value === "persona-settings") setPersonasOpen(true);
    else if (value === "translator-settings") setTranslatorsOpen(true);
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
            const personaInSessionName = () =>
              persona()?.inChatName?.trim() || persona()?.name?.trim() || "";
            const macroUserName = () =>
              personaInSessionName() ||
              auth.user()?.displayName?.trim() ||
              auth.user()?.username?.trim() ||
              "User";
            const userAvatarUrl = () =>
              persona()?.avatarUrl ?? auth.user()?.avatarUrl ?? null;
            const macroContext = (): MacroContext => ({
              user: macroUserName(),
              persona: personaInSessionName() || undefined,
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
              else if (value === "pins") setPinnedOpen(true);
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
                      <Avatar
                        class={cn(
                          "size-8 shrink-0",
                          shouldBlurNsfw(bot().nsfw) && "overflow-hidden",
                        )}
                      >
                        <Show when={bot().avatarUrl}>
                          {(src) => (
                            <AvatarImage
                              src={src() ?? ""}
                              alt=""
                              class={cn(
                                shouldBlurNsfw(bot().nsfw) && "blur-lg",
                              )}
                            />
                          )}
                        </Show>
                        <AvatarFallback>{getInitials(bot().name)}</AvatarFallback>
                      </Avatar>
                      <span class="text-foreground/90 min-w-0 truncate text-sm font-medium">
                        {bot().name}
                      </span>
                    </div>

                    <div class="flex items-center gap-1.5">
                      <InkWellPanel class="hidden sm:flex" />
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
                          <DropdownMenuItem value="pins">
                            <PinIcon />
                            Pinned messages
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
                  <div class="px-3 pb-2 sm:hidden">
                    <InkWellPanel class="w-full" />
                  </div>
                </header>

                <main class="min-h-0 flex-1 overflow-y-auto">
                  <div class="mx-auto flex w-full max-w-5xl flex-col gap-3 px-3 py-4 sm:px-4">
                    <Show
                      when={transcript().length > 0}
                      fallback={
                        <p class="text-muted-foreground py-16 text-center text-sm">
                          No messages yet. Say hello to {speaker()}.
                        </p>
                      }
                    >
                      <Show when={hiddenMessageCount() > 0}>
                        <div class="flex justify-center">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              setVisibleCount(
                                (count) => count + MESSAGE_WINDOW,
                              )
                            }
                          >
                            Show {Math.min(hiddenMessageCount(), MESSAGE_WINDOW)}{" "}
                            earlier message
                            {Math.min(hiddenMessageCount(), MESSAGE_WINDOW) === 1
                              ? ""
                              : "s"}
                          </Button>
                        </div>
                      </Show>
                      <For each={visibleTranscript()}>
                        {(message) => {
                          const isUser = message.role === "user";
                          const branch = () => siblings().get(message.id);
                          const hasBranches = () => (branch()?.count ?? 0) > 1;
                          return (
                            <article
                              class={cn(
                                "border-border bg-card/80 rounded-xl border px-3 py-2.5 shadow-sm transition-colors hover:border-foreground/20 [content-visibility:auto] [contain-intrinsic-size:auto_120px]",
                                isUser && "bg-card/50",
                              )}
                            >
                              <div class="flex gap-3">
                                <div class="bg-muted border-border mt-0.5 grid size-10 shrink-0 place-items-center overflow-hidden rounded-xl border">
                                  <Show
                                    when={isUser ? userAvatarUrl() : bot().avatarUrl}
                                    fallback={
                                      isUser ? (
                                        <UserIcon class="text-muted-foreground size-5" />
                                      ) : (
                                        <span class="text-muted-foreground text-xs font-semibold">
                                          {getInitials(speaker())}
                                        </span>
                                      )
                                    }
                                  >
                                    {(src) => (
                                      <img
                                        src={src() ?? ""}
                                        alt=""
                                        loading="lazy"
                                        decoding="async"
                                        class={cn(
                                          "size-full object-cover",
                                          !isUser &&
                                            shouldBlurNsfw(bot().nsfw) &&
                                            "blur-lg",
                                        )}
                                      />
                                    )}
                                  </Show>
                                </div>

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
                                      {isUser ? macroUserName() : speaker()}
                                    </span>
                                    <Show when={message.pinned}>
                                      <span
                                        class="text-primary shrink-0"
                                        title="Pinned memory"
                                        aria-label="Pinned memory"
                                      >
                                        <PinIcon class="size-3.5" />
                                      </span>
                                    </Show>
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
                                    <Show
                                      when={
                                        editingId() !== message.id &&
                                        streamingId() !== message.id
                                      }
                                    >
                                      <DropdownMenu
                                        onAction={(value) => {
                                          if (value === "regenerate") {
                                            void regenerate(message.id);
                                          } else if (value === "edit") {
                                            startEdit(message);
                                          } else if (value === "copy") {
                                            void copyText(
                                              substituteMacros(
                                                message.content,
                                                macroContext(),
                                              ),
                                            ).catch(() => undefined);
                                          } else if (value === "fork") {
                                            void forkFromMessage(message);
                                          } else if (value === "pin") {
                                            void togglePin(message);
                                          } else if (value === "delete") {
                                            setPendingDelete(message);
                                          }
                                        }}
                                      >
                                        <DropdownMenuTrigger
                                          render={(partProps) => (
                                            <button
                                              type="button"
                                              {...partProps}
                                              class="text-muted-foreground hover:bg-muted hover:text-foreground grid size-6 cursor-pointer place-items-center rounded-md transition-colors"
                                              aria-label="Message actions"
                                              title="Message actions"
                                            >
                                              <MoreHorizontalIcon class="size-4" />
                                            </button>
                                          )}
                                        />
                                        <DropdownMenuContent
                                          align="end"
                                          class="w-44"
                                        >
                                          <Show when={!isUser}>
                                            <DropdownMenuItem
                                              value="regenerate"
                                              disabled={
                                                messageBusy() !== null ||
                                                switching() ||
                                                cooldownRemainingSeconds() > 0
                                              }
                                            >
                                              <ResetIcon
                                                class={cn(
                                                  "size-3.5",
                                                  messageBusy() ===
                                                    message.id &&
                                                    "animate-spin",
                                                )}
                                              />
                                              Regenerate reply
                                            </DropdownMenuItem>
                                          </Show>
                                          <DropdownMenuItem
                                            value="edit"
                                            disabled={messageBusy() !== null}
                                          >
                                            <PencilIcon class="size-3.5" />
                                            Edit message
                                          </DropdownMenuItem>
                                          <DropdownMenuItem value="copy">
                                            <CopyIcon class="size-3.5" />
                                            Copy message
                                          </DropdownMenuItem>
                                          <DropdownMenuItem
                                            value="fork"
                                            disabled={
                                              forkingId() !== null ||
                                              messageBusy() !== null ||
                                              creatingNew()
                                            }
                                          >
                                            <GitBranchIcon class="size-3.5" />
                                            Fork chat from here
                                          </DropdownMenuItem>
                                          <DropdownMenuItem
                                            value="pin"
                                            disabled={
                                              pinBusy() !== null ||
                                              messageBusy() !== null
                                            }
                                          >
                                            <PinIcon class="size-3.5" />
                                            {message.pinned
                                              ? "Unpin message"
                                              : "Pin message"}
                                          </DropdownMenuItem>
                                          <DropdownMenuItem
                                            value="delete"
                                            variant="destructive"
                                            disabled={messageBusy() !== null}
                                          >
                                            <TrashIcon class="size-3.5" />
                                            Delete message
                                          </DropdownMenuItem>
                                        </DropdownMenuContent>
                                      </DropdownMenu>
                                    </Show>
                                    <Show when={editingId() === message.id}>
                                      <button
                                        type="button"
                                        class="text-muted-foreground hover:bg-muted hover:text-destructive grid size-6 cursor-pointer place-items-center rounded-md transition-colors disabled:pointer-events-none disabled:opacity-30"
                                        aria-label="Cancel edit"
                                        title="Cancel edit"
                                        disabled={messageBusy() === message.id}
                                        onClick={cancelEdit}
                                      >
                                        <XIcon class="size-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        class="text-primary hover:bg-primary/10 grid size-6 cursor-pointer place-items-center rounded-md transition-colors disabled:pointer-events-none disabled:opacity-30"
                                        aria-label="Save changes"
                                        title="Save changes"
                                        disabled={
                                          messageBusy() === message.id ||
                                          !editText().trim()
                                        }
                                        onClick={() => void saveEdit(message.id)}
                                      >
                                        <Show
                                          when={messageBusy() === message.id}
                                          fallback={
                                            <CheckIcon class="size-3.5" />
                                          }
                                        >
                                          <Spinner class="size-3.5" />
                                        </Show>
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
                                            <RichText
                                              class="text-[15px] leading-relaxed"
                                              text={substituteMacros(
                                                message.content,
                                                macroContext(),
                                              )}
                                              cursor={
                                                streamingId() === message.id
                                              }
                                            />
                                          </Show>
                                          <Show
                                            when={
                                              streamingId() === message.id &&
                                              !message.content.trim()
                                            }
                                          >
                                            <div class="text-muted-foreground flex h-6 items-center gap-0.5 text-lg leading-none">
                                              <span class="animate-bounce [animation-delay:-0.2s]">
                                                .
                                              </span>
                                              <span class="animate-bounce [animation-delay:-0.1s]">
                                                .
                                              </span>
                                              <span class="animate-bounce">
                                                .
                                              </span>
                                            </div>
                                          </Show>
                                        </div>
                                      }
                                    >
                                    <div class="space-y-2">
                                      <Textarea
                                        value={editText()}
                                        class="border-0! bg-transparent! p-0! min-h-0! w-full resize-none text-[15px]! leading-relaxed shadow-none focus-visible:ring-0! dark:bg-transparent!"
                                        aria-label="Edit message"
                                        onInput={(event) =>
                                          setEditText(event.currentTarget.value)
                                        }
                                      />
                                      <p class="text-muted-foreground text-xs">
                                        Editing an older message invalidates the
                                        prefix cache from that point and may
                                        consume more Ink.
                                      </p>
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
                    <Show when={sending() && !streamingId()}>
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

                  <Show when={cooldownRemainingSeconds() > 0}>
                    <p
                      class="text-muted-foreground mb-2 text-center text-sm"
                      role="status"
                    >
                      Slow down — next generation in{" "}
                      <span class="text-foreground font-medium tabular-nums">
                        {formatCooldown(cooldownRemainingSeconds())}
                      </span>
                    </p>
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
                      class="max-h-[50dvh] min-h-12 w-full resize-none border-0 bg-transparent px-1.5 pt-1 text-[15px] leading-relaxed field-sizing-content focus-visible:ring-0 dark:bg-transparent"
                      placeholder={
                        hasProviderKey() === false
                          ? "Add a BYOK key in AI Keys to get replies"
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
                      <DropdownMenu
                        onAction={handleComposerMenu}
                      >
                        <DropdownMenuTrigger
                          render={(partProps) => (
                            <button
                              type="button"
                              {...partProps}
                              class="text-muted-foreground hover:bg-muted hover:text-foreground grid size-9 shrink-0 cursor-pointer place-items-center rounded-full transition-colors sm:hidden"
                              aria-label="Message tools"
                              title="Message tools"
                            >
                              <MenuIcon class="size-5" />
                            </button>
                          )}
                        />
                        <DropdownMenuContent align="start" class="w-60">
                          <DropdownMenuItem
                            value="impersonate"
                            disabled={
                              sending() ||
                              (!impersonating() &&
                                (cooldownRemainingSeconds() > 0 ||
                                  translating()))
                            }
                          >
                            <SparklesIcon class="size-3.5" />
                            {impersonating()
                              ? "Stop impersonating"
                              : `Impersonate as ${personaInSessionName() || "No persona"}`}
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            value="translate"
                            disabled={
                              !translating() &&
                              (!currentTranslator() ||
                                !draft().trim() ||
                                sending() ||
                                impersonating())
                            }
                          >
                            <LanguagesIcon class="size-3.5" />
                            {translating()
                              ? "Stop translating"
                              : `Translate to ${currentTranslator()?.name ?? "Translator"}`}
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            value="persona-settings"
                            disabled={personaBusy()}
                          >
                            <UserIcon class="size-3.5" />
                            Persona Settings
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            value="translator-settings"
                            disabled={translatorBusy()}
                          >
                            <LanguagesIcon class="size-3.5" />
                            Translator Settings
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                      <button
                        type="button"
                        class="text-muted-foreground hover:bg-muted hover:text-foreground grid size-9 shrink-0 cursor-pointer place-items-center rounded-full transition-colors"
                        aria-label="Add files or photos"
                        title="Add files or photos"
                        onClick={() => attachmentInput?.click()}
                      >
                        <PlusIcon class="size-5" />
                      </button>

                      <div class="hidden min-w-0 flex-1 items-center gap-1 sm:flex">
                        <button
                          type="button"
                          class="text-foreground/90 hover:bg-muted inline-flex h-9 min-w-0 max-w-48 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-sm font-medium transition-colors disabled:opacity-50"
                          disabled={personaBusy()}
                          aria-label="Choose persona"
                          title="Persona for this session"
                          onClick={() => setPersonasOpen(true)}
                        >
                          <span class="min-w-0 truncate">
                            {persona()?.name ?? "No persona"}
                          </span>
                          <ChevronDownIcon class="text-muted-foreground size-3.5 shrink-0" />
                        </button>

                        <button
                          type="button"
                          class="text-muted-foreground hover:bg-muted hover:text-foreground inline-flex h-9 min-w-0 max-w-36 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-xs font-medium transition-colors disabled:opacity-50"
                          disabled={translatorBusy()}
                          aria-label="Choose translator"
                          title="Translator used by the translate button"
                          onClick={() => setTranslatorsOpen(true)}
                        >
                          <LanguagesIcon class="size-4 shrink-0" />
                          <span class="min-w-0 truncate">
                            {currentTranslator()?.name ?? "Translator"}
                          </span>
                          <ChevronDownIcon class="text-muted-foreground size-3.5 shrink-0" />
                        </button>
                      </div>

                      <div class="ml-auto flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          class="text-muted-foreground hover:bg-muted hover:text-foreground hidden size-9 shrink-0 cursor-pointer place-items-center rounded-full transition-colors disabled:opacity-50 sm:grid"
                          aria-label={
                            translating()
                              ? "Stop translating"
                              : "Translate message"
                          }
                          title={
                            translating()
                              ? "Stop translating"
                              : currentTranslator()
                                ? `Translate to ${currentTranslator()!.name}`
                                : "Choose a translator first"
                          }
                          disabled={
                            !translating() &&
                            (!currentTranslator() ||
                              !draft().trim() ||
                              sending() ||
                              impersonating())
                          }
                          onClick={() => void translateDraft()}
                        >
                          <Show
                            when={translating()}
                            fallback={<LanguagesIcon class="size-4" />}
                          >
                            <SquareIcon class="size-3.5 fill-current" />
                          </Show>
                        </button>

                        <button
                          type="button"
                          class="text-muted-foreground hover:bg-muted hover:text-foreground hidden size-9 shrink-0 cursor-pointer place-items-center rounded-full transition-colors disabled:opacity-50 sm:grid"
                          aria-label={
                            impersonating()
                              ? "Stop generating impersonation"
                              : "Generate persona impersonation"
                          }
                        title={
                          impersonating()
                            ? "Stop generating"
                            : cooldownRemainingSeconds() > 0
                              ? `Ready in ${formatCooldown(cooldownRemainingSeconds())}`
                              : draft().trim()
                                ? "Write a message as your persona, using the field text as a guide"
                                : "Write a message as your persona"
                        }
                        disabled={
                          sending() ||
                          (!impersonating() &&
                            (cooldownRemainingSeconds() > 0 || translating()))
                        }
                        onClick={() => void impersonate()}
                      >
                        <Show
                          when={impersonating()}
                          fallback={<SparklesIcon class="size-4" />}
                        >
                          <SquareIcon class="size-3.5 fill-current" />
                        </Show>
                      </button>

                        <Show
                          when={sending()}
                          fallback={
                            <Button
                              type="submit"
                              size="icon"
                              class="size-10 shrink-0 rounded-full"
                              disabled={
                                impersonating() ||
                                translating() ||
                                cooldownRemainingSeconds() > 0
                              }
                              aria-label={
                                cooldownRemainingSeconds() > 0
                                  ? `Ready in ${formatCooldown(cooldownRemainingSeconds())}`
                                  : draft().trim() ||
                                      pendingAttachments().length > 0
                                    ? "Send message"
                                    : "Continue conversation"
                              }
                              title={
                                cooldownRemainingSeconds() > 0
                                  ? `Ready in ${formatCooldown(cooldownRemainingSeconds())}`
                                  : draft().trim() ||
                                      pendingAttachments().length > 0
                                    ? "Send message"
                                    : "Continue conversation"
                              }
                            >
                              <SendIcon class="size-4" />
                            </Button>
                          }
                        >
                          <Button
                            type="button"
                            size="icon"
                            class="size-10 shrink-0 rounded-full"
                            onClick={stopGenerating}
                            aria-label="Stop generating"
                            title="Stop generating"
                          >
                            <SquareIcon class="size-3.5 fill-current" />
                          </Button>
                        </Show>
                      </div>
                    </div>
                  </form>
                </div>

                <Show when={settingsOpen()}>
                  <BotSettingsDialog
                    open
                    onOpenChange={setSettingsOpen}
                    sessionId={sessionId()}
                    snapshot={current().botSnapshot}
                    overrides={current().botOverrides}
                    snapshotAt={current().snapshotAt}
                    language={current().settings.language ?? null}
                    memorySummary={current().memory?.summary ?? null}
                    persona={
                      persona()
                        ? {
                            name: personaInSessionName(),
                            description: persona()!.description,
                          }
                        : null
                    }
                    onUpdated={(updated) => {
                      setSession(updated);
                      setMessages(updated.messages);
                    }}
                  />
                </Show>

                <Show when={secretsOpen()}>
                  <SessionSecretsDialog
                    open
                    onOpenChange={(open) => {
                      setSecretsOpen(open);
                      if (open) return;
                      void Promise.all([fetchSecrets(), loadByok()])
                        .then(([secrets]) =>
                          setHasProviderKey(
                            Boolean(
                              secrets.deepseek.configured ||
                                secrets.openrouter.configured ||
                                byokConfigured(),
                            ),
                          ),
                        )
                        .catch(() => undefined);
                    }}
                  />
                </Show>

                <Show when={sessionSettingsOpen()}>
                  <SessionSettingsDialog
                    open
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
                </Show>

                <Show when={personasOpen()}>
                  <PersonasDialog
                    open
                    onOpenChange={setPersonasOpen}
                    selectedId={current().settings.personaId ?? null}
                    allowNone
                    onSelect={(entry) => {
                      void changePersona(entry?.id ?? null);
                    }}
                    onDeleted={(id) => {
                      if (current().settings.personaId !== id) return;
                      setSession((previous) =>
                        previous
                          ? {
                              ...previous,
                              settings: { ...previous.settings, personaId: null },
                            }
                          : previous,
                      );
                    }}
                  />
                </Show>

                <Show when={translatorsOpen()}>
                  <TranslatorsDialog
                    open
                    onOpenChange={setTranslatorsOpen}
                    selectedId={current().settings.translatorId ?? null}
                    allowNone
                    onSelect={(translator) => {
                      void changeTranslator(translator?.id ?? null);
                    }}
                    onDeleted={(id) => {
                      if (current().settings.translatorId !== id) return;
                      setSession((previous) =>
                        previous
                          ? {
                              ...previous,
                              settings: {
                                ...previous.settings,
                                translatorId: null,
                              },
                            }
                          : previous,
                      );
                    }}
                  />
                </Show>

                <Show when={memoryOpen()}>
                  <SessionMemoryDialog
                    open
                    onOpenChange={setMemoryOpen}
                    sessionId={sessionId()}
                    memory={current().memory}
                    messageCount={transcript().length}
                    autoSummary={current().settings.autoSummary !== false}
                    onUpdated={(updated) => {
                      setSession(updated);
                      setMessages(updated.messages);
                    }}
                  />
                </Show>

                <Show when={pinnedOpen()}>
                  <PinnedMessagesDialog
                    open
                    onOpenChange={setPinnedOpen}
                    messages={messages()}
                    speaker={speaker()}
                    limit={tierLimits().maxPinnedMessages}
                    busyId={pinBusy()}
                    onJump={(messageId) => {
                      setPinnedOpen(false);
                      void goToMessage(messageId, "message");
                    }}
                    onUnpin={(message) => void togglePin(message)}
                  />
                </Show>

                <Show when={allSessionsOpen()}>
                  <AllSessionsDialog
                    open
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
                </Show>

                <Show when={treeOpen()}>
                  <SessionTreeDialog
                    open
                    onOpenChange={setTreeOpen}
                    messages={messages()}
                    activeLeafId={current().activeLeafId}
                    botName={speaker()}
                    botAvatarUrl={bot().avatarUrl}
                    botAvatarBlurred={shouldBlurNsfw(bot().nsfw)}
                    botInitials={getInitials(speaker())}
                    onJump={(messageId) => {
                      setTreeOpen(false);
                      void goToMessage(messageId, "message");
                    }}
                  />
                </Show>

                <Show when={pendingDelete() !== null}>
                  <ConfirmDialog
                    open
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
                </Show>

                <UpgradeDialog
                  open={upgradePrompt() !== null}
                  onOpenChange={(open) => {
                    if (!open) setUpgradePrompt(null);
                  }}
                  title={upgradePrompt()?.title ?? ""}
                  description={upgradePrompt()?.description ?? ""}
                />
              </>
            );
          }}
        </Show>
      </Show>
    </div>
  );
}
