import type { BehaviorSettings } from "./behavior";
import { byokRequestHeaders } from "./byok";
import type { InkState, InkTierId } from "./ink";
import { applyInkState } from "./ink-state";
import type { ThemeName } from "./theme";
import type {
  BotTranslations,
  LorebookTranslations,
} from "./localization";
import type {
  BotFormValues,
  LorebookEntry,
  LorebookFormValues,
  LorebookSettings,
  Persona,
  PersonaFormValues,
  Translator,
  TranslatorFormValues,
} from "./schemas";

export type { Persona, Translator } from "./schemas";

/**
 * Browser-side client for the content API (`/api/bots`, `/api/lorebooks`).
 * Runs same-origin in production and through the Vite proxy in development;
 * `VITE_API_URL` can point at a split origin (the Tauri shell) when needed.
 */
const API_BASE = import.meta.env.VITE_API_URL ?? "";

export interface BotSummary {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  description: string;
  tags: string[];
  languages: string[];
  visibility: string;
  nsfw: boolean;
  avatarUrl: string | null;
  byline: string;
  ownerUsername: string | null;
  ownerPlan?: InkTierId | null;
  createdAt: number;
  totalTokens?: number;
  likes?: number;
  dislikes?: number;
  favorites?: number;
  sessions?: number;
  messagesReceived?: number;
}

export interface BotRecord extends Omit<BotSummary, "createdAt"> {
  creatorNote: string;
  inChatName: string;
  anonymous: boolean;
  scenario: string;
  lorebookId: string | null;
  lorebookIds: string[];
  linkedLorebooks?: Array<{
    id: string;
    slug: string;
    name: string;
    avatarUrl: string | null;
    entryCount?: number;
    nsfw?: boolean;
  }>;
  translations?: BotTranslations;
  /** True when the signed-in reader owns this bot. */
  isOwner?: boolean;
  /** Greeting variations keyed by language. */
  greetings: Record<
    string,
    { greetings: { text: string; label: string }[]; default: number }
  >;
  behavior: Record<string, string>;
  customInstruction: string;
  postHistoryInstruction?: string;
  systemPrompt: string;
  createdAt: string | number;
  updatedAt: string | number;
}

export interface LorebookSummary {
  id: string;
  slug: string;
  name: string;
  summary: string;
  tags: string[];
  languages: string[];
  visibility: string;
  nsfw: boolean;
  avatarUrl: string | null;
  byline: string;
  ownerUsername: string | null;
  ownerPlan?: InkTierId | null;
  entryCount: number;
  createdAt: number;
  totalTokens?: number;
  likes?: number;
  dislikes?: number;
  favorites?: number;
}

export interface LorebookRecord extends Omit<LorebookSummary, "createdAt"> {
  creatorNote: string;
  anonymous: boolean;
  settings: LorebookSettings;
  entries: LorebookEntry[];
  translations?: LorebookTranslations;
  /** True when the signed-in reader owns this lorebook. */
  isOwner?: boolean;
  /** Legacy single-blob body; present for older rows only. */
  body: string;
  createdAt: string | number;
  updatedAt: string | number;
}

/** A tag drawn from the shared tag table, with its current usage count. */
export interface TagSuggestion {
  name: string;
  count: number;
}

export type EngagementTargetType = "bot" | "lorebook";

export interface EngagementSummary {
  likes: number;
  dislikes: number;
  favorites: number;
  myVote: -1 | 0 | 1;
  myFavorite: boolean;
}

export interface PublicUser {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  plan: InkTierId;
  createdAt: number;
}

export interface FollowsResponse {
  followers: PublicUser[];
  following: PublicUser[];
  followerCount: number;
  followingCount: number;
  isFollowing: boolean;
}

export interface NotificationItem {
  id: string;
  type: string;
  targetType: string;
  targetId: string;
  targetName: string;
  commentId: string | null;
  preview: string;
  createdAt: number;
  readAt: number | null;
  unread: boolean;
  actor: {
    id: string;
    username: string;
    displayName: string;
    avatarUrl: string | null;
    plan: InkTierId;
  } | null;
}

export type ChatMessageRole = "user" | "assistant" | "system";

export interface SessionBotSummary {
  id: string;
  slug: string;
  name: string;
  avatarUrl: string | null;
  inChatName: string;
  nsfw: boolean;
}

export interface SessionLorebookSummary {
  id: string;
  slug: string;
  name: string;
  avatarUrl: string | null;
}

export interface ChatAttachment {
  url: string;
  name: string;
  type: string;
  size?: number;
  key?: string;
}

export interface SessionMessage {
  id: string;
  parentId: string | null;
  role: "user" | "assistant" | "system";
  content: string;
  attachments?: ChatAttachment[];
  pinned?: boolean;
  createdAt: number;
}

export interface SessionSummary {
  id: string;
  bot: SessionBotSummary;
  lorebooks: SessionLorebookSummary[];
  parentSessionId: string | null;
  title: string;
  messageCount: number;
  lastMessage: string;
  snapshotAt: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface SessionMemory {
  summary: string;
  /** Active-path message count when the summary was last saved. */
  messageCount: number;
  /** Last message folded into the rolling summary by sawtooth pruning. */
  prunedThroughId?: string | null;
  updatedAt: number;
}

export async function fetchInk(): Promise<InkState> {
  const data = await request<{ ink: InkState }>("/api/ink");
  return data.ink;
}


export type SecretProvider = "deepseek" | "openrouter";

export interface ProviderSecretStatus {
  configured: boolean;
  last4: string;
  managed?: boolean;
}

export interface ProviderSecrets {
  deepseek: ProviderSecretStatus;
  openrouter: ProviderSecretStatus;
  updatedAt: number | null;
}

export interface SessionSettings {
  title?: string;
  personaId?: string | null;
  /** Language whose greetings and opening branch this session uses. */
  language?: string;
  /** Catppuccin flavor override while this conversation is open. */
  theme?: ThemeName | null;
  /** False opts out of automatic summaries while pruning (absence = enabled). */
  autoSummary?: boolean;
  /** Translator used by the composer's translate button in this session. */
  translatorId?: string | null;
}

export interface SessionPatch {
  memory?: { summary: string; messageCount: number } | null;
  settings?: SessionSettings;
}

export interface SessionBotSnapshot {
  tagline: string;
  inChatName: string;
  description: string;
  scenario: string;
  behavior?: Partial<BehaviorSettings>;
  customInstruction?: string;
  postHistoryInstruction?: string;
  languages?: string[];
  greetings?: Record<
    string,
    { greetings: { text: string; label?: string }[]; default?: number }
  >;
  capturedAt: number;
}

/** Session-local definition overrides layered over the bot snapshot. */
export interface BotDefinitionOverrides {
  inChatName?: string;
  description?: string;
  scenario?: string;
  behavior?: Partial<BehaviorSettings>;
  customInstruction?: string;
  postHistoryInstruction?: string;
}

export interface SessionDetail extends SessionSummary {
  messages: SessionMessage[];
  /** Message the active branch currently ends on. */
  activeLeafId: string | null;
  /** Frozen bot copy the session reads from (used for the character bio). */
  botSnapshot: SessionBotSnapshot | null;
  /** Definition overrides for this session; null when using the snapshot as-is. */
  botOverrides: BotDefinitionOverrides | null;
  memory: SessionMemory | null;
  settings: SessionSettings;
}

export class ApiError extends Error {
  status: number;
  /** Machine-readable server code, e.g. `persona_limit_reached`. */
  code?: string;
  /** Plan limit attached to limit errors when the server includes one. */
  limit?: number;
  /** Seconds until the next rate-limited request is allowed. */
  retryAfterSeconds?: number;
  constructor(
    message: string,
    status: number,
    extra: { code?: string; limit?: number; retryAfterSeconds?: number } = {},
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = extra.code;
    this.limit = extra.limit;
    this.retryAfterSeconds = extra.retryAfterSeconds;
  }
}

/** Build an `ApiError` from a `{ error, code, limit }` JSON failure payload. */
function errorFromPayload(data: unknown, status: number): ApiError {
  const record =
    data && typeof data === "object" ? (data as Record<string, unknown>) : null;
  const message =
    (record && typeof record.error === "string" && record.error) ||
    `Request failed (${status})`;
  const code =
    record && typeof record.code === "string" ? record.code : undefined;
  const limit =
    record && typeof record.limit === "number" && Number.isFinite(record.limit)
      ? record.limit
      : undefined;
  const retryAfterSeconds =
    record &&
    typeof record.retryAfterSeconds === "number" &&
    Number.isFinite(record.retryAfterSeconds)
      ? Math.max(1, Math.ceil(record.retryAfterSeconds))
      : undefined;
  return new ApiError(message, status, {
    code,
    limit,
    ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
  });
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    credentials: "include",
    ...init,
    headers: {
      ...byokRequestHeaders(),
      ...(init?.body ? { "content-type": "application/json" } : {}),
      ...init?.headers,
    },
  });

  const data = await response.json().catch(() => null);
  if (!response.ok) throw errorFromPayload(data, response.status);
  return data as T;
}

/** Public bot feed, or the caller's own bots with `mine`. */
export async function fetchBots(mine = false): Promise<BotSummary[]> {
  const data = await request<{ bots: BotSummary[] }>(
    `/api/bots${mine ? "?mine=1" : ""}`,
  );
  return data.bots;
}

/** A single bot by slug. Throws an `ApiError` with status 404 when missing. */
export async function fetchBot(slug: string): Promise<BotRecord> {
  const data = await request<{ bot: BotRecord }>(
    `/api/bots/${encodeURIComponent(slug)}`,
  );
  return data.bot;
}

export async function createBot(
  values: BotFormValues & {
    avatarUrl?: string | null;
    avatarKey?: string | null;
  },
): Promise<BotRecord> {
  const data = await request<{ bot: BotRecord }>("/api/bots", {
    method: "POST",
    body: JSON.stringify(values),
  });
  return data.bot;
}

export async function updateBot(
  slug: string,
  values: BotFormValues & {
    avatarUrl?: string | null;
    avatarKey?: string | null;
  },
): Promise<BotRecord> {
  const data = await request<{ bot: BotRecord }>(
    `/api/bots/${encodeURIComponent(slug)}`,
    { method: "PATCH", body: JSON.stringify(values) },
  );
  return data.bot;
}

export async function fetchLorebooks(mine = false): Promise<LorebookSummary[]> {
  const data = await request<{ lorebooks: LorebookSummary[] }>(
    `/api/lorebooks${mine ? "?mine=1" : ""}`,
  );
  return data.lorebooks;
}

export async function fetchLorebook(slug: string): Promise<LorebookRecord> {
  const data = await request<{ lorebook: LorebookRecord }>(
    `/api/lorebooks/${encodeURIComponent(slug)}`,
  );
  return data.lorebook;
}

export async function createLorebook(
  values: LorebookFormValues & {
    avatarUrl?: string | null;
    avatarKey?: string | null;
  },
): Promise<LorebookRecord> {
  const data = await request<{ lorebook: LorebookRecord }>("/api/lorebooks", {
    method: "POST",
    body: JSON.stringify(values),
  });
  return data.lorebook;
}

export async function updateLorebook(
  slug: string,
  values: LorebookFormValues & {
    avatarUrl?: string | null;
    avatarKey?: string | null;
  },
): Promise<LorebookRecord> {
  const data = await request<{ lorebook: LorebookRecord }>(
    `/api/lorebooks/${encodeURIComponent(slug)}`,
    { method: "PATCH", body: JSON.stringify(values) },
  );
  return data.lorebook;
}

/** Save a bot's language list, translation overrides, and localized greetings. */
export async function updateBotLocalization(
  slug: string,
  values: {
    languages: string[];
    translations: BotTranslations;
    greetings?: BotRecord["greetings"];
  },
): Promise<void> {
  await request(`/api/bots/${encodeURIComponent(slug)}/localization`, {
    method: "PATCH",
    body: JSON.stringify(values),
  });
}

/** Save a lorebook's language list and translation overrides. */
export async function updateLorebookLocalization(
  slug: string,
  values: {
    languages: string[];
    translations: LorebookTranslations;
  },
): Promise<void> {
  await request(`/api/lorebooks/${encodeURIComponent(slug)}/localization`, {
    method: "PATCH",
    body: JSON.stringify(values),
  });
}

/** AI-translate one field to a target language using the reader's provider key. */
export interface TranslateFieldValues {
  text: string;
  from?: string;
  to?: string;
  /** Rewrite as a saved translator instead of a plain language. */
  translatorId?: string;
  context?: string;
  rich?: boolean;
}

export async function translateFieldText(
  values: TranslateFieldValues,
): Promise<string> {
  const data = await request<{ text: string; ink?: InkState }>(
    "/api/localize/translate",
    {
      method: "POST",
      body: JSON.stringify(values),
    },
  );
  applyInkState(data.ink);
  return data.text;
}

export interface GenerationStreamHandlers {
  onDelta?: (text: string) => void;
}

/**
 * Consume an SSE generation stream (`delta` chunks, then `done` with the final
 * field value) and resolve with the completed text.
 */
async function streamGenerationText(
  path: string,
  body: unknown,
  options: { signal?: AbortSignal },
  handlers: GenerationStreamHandlers,
  resultKey: "summary" | "text",
): Promise<string> {
  const response = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    credentials: "include",
    signal: options.signal,
    headers: {
      ...byokRequestHeaders(),
      "content-type": "application/json",
      accept: "text/event-stream",
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw errorFromPayload(data, response.status);
  }
  if (!response.body) {
    throw new Error("Streaming is not supported by this browser.");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let text = "";
  let finalValue: string | null = null;
  let streamError: string | null = null;

  const consume = (block: string) => {
    let event = "message";
    const dataLines: string[] = [];
    for (const line of block.split("\n")) {
      if (line.startsWith("event:")) event = line.slice(6).trim();
      else if (line.startsWith("data:"))
        dataLines.push(line.slice(5).trimStart());
    }
    if (dataLines.length === 0) return;
    const payload = JSON.parse(dataLines.join("\n")) as Record<
      string,
      unknown
    >;
    if (event === "delta") {
      if (typeof payload.text === "string") {
        text += payload.text;
        handlers.onDelta?.(payload.text);
      }
    } else if (event === "done") {
      applyInkState(payload.ink);
      if (typeof payload[resultKey] === "string") {
        finalValue = payload[resultKey] as string;
      }
    } else if (event === "error") {
      streamError =
        typeof payload.error === "string"
          ? payload.error
          : "Generation failed. Try again.";
    }
  };

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      buffer = buffer.replace(/\r\n/g, "\n");
      let boundary = buffer.indexOf("\n\n");
      while (boundary >= 0) {
        const block = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        if (block.trim()) consume(block);
        boundary = buffer.indexOf("\n\n");
      }
      if (streamError) break;
    }
    buffer += decoder.decode();
    if (buffer.trim() && !streamError) consume(buffer);
  } finally {
    reader.releaseLock();
  }

  if (streamError) throw new Error(streamError);
  return finalValue ?? text;
}

/** Stream an AI-written long-term memory summary for the active branch. */
export async function generateSessionSummaryStream(
  id: string,
  options: { signal?: AbortSignal } = {},
  handlers: GenerationStreamHandlers = {},
): Promise<string> {
  return streamGenerationText(
    `/api/sessions/${encodeURIComponent(id)}/memory/generate?stream=1`,
    {},
    options,
    handlers,
    "summary",
  );
}

/** Stream an AI translation for one field, preserving rich markup. */
export async function translateFieldTextStream(
  values: TranslateFieldValues,
  options: { signal?: AbortSignal } = {},
  handlers: GenerationStreamHandlers = {},
): Promise<string> {
  return streamGenerationText(
    "/api/localize/translate?stream=1",
    values,
    options,
    handlers,
    "text",
  );
}

/** The signed-in user's saved personas, oldest first. */
export async function fetchPersonas(): Promise<Persona[]> {
  const data = await request<{ personas: Persona[] }>("/api/personas");
  return data.personas;
}

/** Behavior settings used with no persona selected and copied into new personas. */
export interface PersonaDefaults {
  behavior: BehaviorSettings;
  customInstruction: string;
}

export async function fetchPersonaDefaults(): Promise<PersonaDefaults> {
  const data = await request<{ defaults: PersonaDefaults }>(
    "/api/persona-defaults",
  );
  return data.defaults;
}

export async function updatePersonaDefaults(
  values: Partial<PersonaDefaults>,
): Promise<PersonaDefaults> {
  const data = await request<{ defaults: PersonaDefaults }>(
    "/api/persona-defaults",
    { method: "PATCH", body: JSON.stringify(values) },
  );
  return data.defaults;
}

export async function createPersona(
  values: PersonaFormValues,
): Promise<Persona> {
  const data = await request<{ persona: Persona }>("/api/personas", {
    method: "POST",
    body: JSON.stringify(values),
  });
  return data.persona;
}

export async function updatePersona(
  id: string,
  values: PersonaFormValues,
): Promise<Persona> {
  const data = await request<{ persona: Persona }>(
    `/api/personas/${encodeURIComponent(id)}`,
    { method: "PATCH", body: JSON.stringify(values) },
  );
  return data.persona;
}

/** The signed-in user's saved translators, oldest first. */
export async function fetchTranslators(): Promise<Translator[]> {
  const data = await request<{ translators: Translator[] }>("/api/translators");
  return data.translators;
}

export async function createTranslator(
  values: TranslatorFormValues,
): Promise<Translator> {
  const data = await request<{ translator: Translator }>("/api/translators", {
    method: "POST",
    body: JSON.stringify(values),
  });
  return data.translator;
}

export async function updateTranslator(
  id: string,
  values: TranslatorFormValues,
): Promise<Translator> {
  const data = await request<{ translator: Translator }>(
    `/api/translators/${encodeURIComponent(id)}`,
    { method: "PATCH", body: JSON.stringify(values) },
  );
  return data.translator;
}

export async function deleteTranslator(id: string): Promise<void> {
  await request(`/api/translators/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export async function deletePersona(id: string): Promise<void> {
  await request(`/api/personas/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

/** Every tag used across published content, most-used first. */
export async function fetchTags(): Promise<TagSuggestion[]> {
  const data = await request<{ tags: TagSuggestion[] }>("/api/tags");
  return data.tags;
}

export async function fetchEngagement(
  targetType: EngagementTargetType,
  targetId: string,
): Promise<EngagementSummary> {
  const params = new URLSearchParams({ targetType, targetId });
  const data = await request<{ engagement: EngagementSummary }>(
    `/api/engagement?${params.toString()}`,
  );
  return data.engagement;
}

export async function updateEngagement(input: {
  targetType: EngagementTargetType;
  targetId: string;
  vote?: -1 | 0 | 1;
  favorite?: boolean;
}): Promise<EngagementSummary> {
  const data = await request<{ engagement: EngagementSummary }>(
    "/api/engagement",
    { method: "POST", body: JSON.stringify(input) },
  );
  return data.engagement;
}

export async function fetchFavoriteIds(): Promise<
  { targetType: EngagementTargetType; targetId: string }[]
> {
  const data = await request<{
    favorites: { targetType: EngagementTargetType; targetId: string }[];
  }>("/api/favorites");
  return data.favorites;
}

export interface LeaderboardEntry {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  plan: InkTierId;
  cards: number;
  followers: number;
  favorites: number;
  likes: number;
  dislikes: number;
  sessions: number;
  uniqueUsers: number;
  messages: number;
  messagesPerSession: number;
  sessionsPerUser: number;
  messagesPerCard: number;
}

export async function fetchLeaderboard(): Promise<LeaderboardEntry[]> {
  const data = await request<{ entries: LeaderboardEntry[] }>(
    "/api/leaderboard",
  );
  return data.entries;
}

export async function fetchUsers(): Promise<PublicUser[]> {
  const data = await request<{ users: PublicUser[] }>("/api/users");
  return data.users;
}

export async function fetchUser(username: string): Promise<PublicUser> {
  const data = await request<{ user: PublicUser }>(
    `/api/users/${encodeURIComponent(username)}`,
  );
  return data.user;
}

export async function fetchFollows(username: string): Promise<FollowsResponse> {
  const params = new URLSearchParams({ username });
  const data = await request<FollowsResponse>(
    `/api/follows?${params.toString()}`,
  );
  return data;
}

export async function setFollow(
  username: string,
  follow: boolean,
): Promise<boolean> {
  const data = await request<{ following: boolean }>("/api/follows", {
    method: "POST",
    body: JSON.stringify({ username, follow }),
  });
  return data.following;
}

export async function fetchBlocks(): Promise<PublicUser[]> {
  const data = await request<{ blocked: PublicUser[] }>("/api/blocks");
  return data.blocked;
}

export async function setBlock(
  username: string,
  block: boolean,
): Promise<boolean> {
  const data = await request<{ blocked: boolean }>("/api/blocks", {
    method: "POST",
    body: JSON.stringify({ username, block }),
  });
  return data.blocked;
}

export async function fetchNotifications(): Promise<{
  notifications: NotificationItem[];
  unreadCount: number;
}> {
  return request<{ notifications: NotificationItem[]; unreadCount: number }>(
    "/api/notifications",
  );
}

export async function fetchUnreadNotifications(): Promise<number> {
  const data = await request<{ unreadCount: number }>(
    "/api/notifications/unread-count",
  );
  return data.unreadCount;
}

export async function markNotificationRead(id: string): Promise<void> {
  await request(`/api/notifications/${encodeURIComponent(id)}/read`, {
    method: "POST",
  });
}

export async function markAllNotificationsRead(): Promise<void> {
  await request("/api/notifications/read-all", { method: "POST" });
}

export async function fetchSessions(botId?: string): Promise<SessionSummary[]> {
  const query = botId ? `?botId=${encodeURIComponent(botId)}` : "";
  const data = await request<{ sessions: SessionSummary[] }>(
    `/api/sessions${query}`,
  );
  return data.sessions;
}

/** Open the caller's existing session for a bot, or create one with its greeting. */
export async function openSession(
  botSlug: string,
  language?: string,
): Promise<{ session: SessionDetail; created: boolean }> {
  return request<{ session: SessionDetail; created: boolean }>("/api/sessions", {
    method: "POST",
    body: JSON.stringify({ botSlug, language: language || undefined }),
  });
}

export async function fetchSession(id: string): Promise<SessionDetail> {
  const data = await request<{ session: SessionDetail }>(
    `/api/sessions/${encodeURIComponent(id)}`,
  );
  return data.session;
}

/** Start a fresh session with the same bot, branched under the current one. */
export async function newSession(
  id: string,
  language?: string,
): Promise<{ session: SessionDetail; created: boolean }> {
  return request<{ session: SessionDetail; created: boolean }>(
    `/api/sessions/${encodeURIComponent(id)}/new`,
    { method: "POST", body: JSON.stringify({ language: language || undefined }) },
  );
}

/** Update the session's memory summary or settings. */
export async function forkSession(
  id: string,
  messageId?: string,
): Promise<{ session: SessionDetail; created: boolean }> {
  return request<{ session: SessionDetail; created: boolean }>(
    `/api/sessions/${encodeURIComponent(id)}/fork`,
    {
      method: "POST",
      body: JSON.stringify(messageId ? { messageId } : {}),
    },
  );
}

export async function updateSession(
  id: string,
  patch: SessionPatch,
): Promise<SessionDetail> {
  const data = await request<{ session: SessionDetail }>(
    `/api/sessions/${encodeURIComponent(id)}`,
    { method: "PATCH", body: JSON.stringify(patch) },
  );
  return data.session;
}

/** Ask the reader's configured AI provider to summarize the active branch. */
export async function generateSessionSummary(id: string): Promise<string> {
  const data = await request<{ summary: string; ink?: InkState }>(
    `/api/sessions/${encodeURIComponent(id)}/memory/generate`,
    { method: "POST" },
  );
  applyInkState(data.ink);
  return data.summary;
}

/** Which of the reader's own AI provider keys are configured. */
export async function fetchSecrets(): Promise<ProviderSecrets> {
  const data = await request<{ secrets: ProviderSecrets }>("/api/secrets");
  return data.secrets;
}

/** Set or clear the reader's provider API keys; `null` removes a key. */
export async function updateSecrets(patch: {
  deepseek?: string | null;
  openrouter?: string | null;
}): Promise<ProviderSecrets> {
  const data = await request<{ secrets: ProviderSecrets }>("/api/secrets", {
    method: "PATCH",
    body: JSON.stringify(patch),
  });
  return data.secrets;
}

export async function sendSessionMessage(
  id: string,
  content: string,
  attachments?: ChatAttachment[],
): Promise<{
  message?: SessionMessage;
  session: SessionDetail;
  generationError?: string;
}> {
  const data = await request<{
    message?: SessionMessage;
    session: SessionDetail;
    generationError?: string;
    ink?: InkState;
  }>(`/api/sessions/${encodeURIComponent(id)}/messages`, {
    method: "POST",
    body: JSON.stringify({
      content,
      ...(attachments && attachments.length > 0 ? { attachments } : {}),
    }),
  });
  applyInkState(data.ink);
  return data;
}

export interface SendMessageStreamMeta {
  /** Present for normal messages; omitted when continuing with empty input. */
  user?: SessionMessage;
  assistantId: string;
  assistantCreatedAt: number;
  /** Parent id for the assistant reply (the new user row or current leaf). */
  replyParentId?: string | null;
  continued?: boolean;
}

export interface SendMessageStreamHandlers {
  onMeta?: (meta: SendMessageStreamMeta) => void;
  onDelta?: (text: string) => void;
}

/**
 * Send a user message and stream the assistant reply via SSE. Resolves with
 * the final session once the server has persisted the full/partial reply.
 */
export async function sendSessionMessageStream(
  id: string,
  content: string,
  attachments: ChatAttachment[] | undefined,
  options: { signal?: AbortSignal },
  handlers: SendMessageStreamHandlers = {},
): Promise<{ session: SessionDetail; generationError?: string }> {
  const response = await fetch(
    `${API_BASE}/api/sessions/${encodeURIComponent(id)}/messages?stream=1`,
    {
      method: "POST",
      credentials: "include",
      signal: options.signal,
      headers: {
        ...byokRequestHeaders(),
        "content-type": "application/json",
        accept: "text/event-stream",
      },
      body: JSON.stringify({
        content,
        ...(attachments && attachments.length > 0 ? { attachments } : {}),
      }),
    },
  );

  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw errorFromPayload(data, response.status);
  }
  if (!response.body) {
    throw new Error("Streaming is not supported by this browser.");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  const outcome: {
    value: { session: SessionDetail; generationError?: string } | null;
  } = { value: null };

  const consume = (block: string) => {
    let event = "message";
    const dataLines: string[] = [];
    for (const line of block.split("\n")) {
      if (line.startsWith("event:")) event = line.slice(6).trim();
      else if (line.startsWith("data:")) dataLines.push(line.slice(5).trimStart());
    }
    if (dataLines.length === 0) return;
    const payload = JSON.parse(dataLines.join("\n")) as Record<
      string,
      unknown
    >;
    if (event === "meta") {
      const user = payload.user as SessionMessage | undefined;
      const assistantId = payload.assistantId;
      const assistantCreatedAt = payload.assistantCreatedAt;
      if (
        typeof assistantId === "string" &&
        typeof assistantCreatedAt === "number"
      ) {
        handlers.onMeta?.({
          ...(user ? { user } : {}),
          assistantId,
          assistantCreatedAt,
          replyParentId:
            typeof payload.replyParentId === "string"
              ? payload.replyParentId
              : (user?.id ?? null),
          continued: payload.continued === true,
        });
      }
    } else if (event === "delta") {
      if (typeof payload.text === "string") handlers.onDelta?.(payload.text);
    } else if (event === "done") {
      applyInkState(payload.ink);
      if (payload.session) {
        outcome.value = {
          session: payload.session as SessionDetail,
          ...(typeof payload.generationError === "string"
            ? { generationError: payload.generationError }
            : {}),
        };
      }
    } else if (event === "error") {
      throw new Error(
        typeof payload.error === "string"
          ? payload.error
          : "The reply stream failed.",
      );
    }
  };

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      buffer = buffer.replace(/\r\n/g, "\n");
      let boundary = buffer.indexOf("\n\n");
      while (boundary >= 0) {
        const block = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        if (block.trim()) consume(block);
        boundary = buffer.indexOf("\n\n");
      }
    }
    buffer += decoder.decode();
    if (buffer.trim()) consume(buffer);
  } finally {
    reader.releaseLock();
  }

  if (!outcome.value) {
    throw new Error("The reply stream ended unexpectedly.");
  }
  return outcome.value;
}

/** Ask the configured provider to write the next user message as the persona. */
export async function impersonateSession(
  id: string,
  guide?: string,
): Promise<string> {
  const data = await request<{ text: string; ink?: InkState }>(
    `/api/sessions/${encodeURIComponent(id)}/impersonate`,
    {
      method: "POST",
      body: JSON.stringify(guide?.trim() ? { guide } : {}),
    },
  );
  applyInkState(data.ink);
  return data.text;
}

/** Stream the next user message as the persona into the composer. */
export async function impersonateSessionStream(
  id: string,
  options: { signal?: AbortSignal; guide?: string } = {},
  handlers: GenerationStreamHandlers = {},
): Promise<string> {
  return streamGenerationText(
    `/api/sessions/${encodeURIComponent(id)}/impersonate?stream=1`,
    options.guide?.trim() ? { guide: options.guide } : {},
    options,
    handlers,
    "text",
  );
}

/** Rewrite a message's text, keeping its place in the tree. */
export async function editSessionMessage(
  id: string,
  messageId: string,
  content: string,
): Promise<SessionDetail> {
  const data = await request<{ session: SessionDetail }>(
    `/api/sessions/${encodeURIComponent(id)}/messages/${encodeURIComponent(messageId)}`,
    { method: "PATCH", body: JSON.stringify({ content }) },
  );
  return data.session;
}

/** Delete a message and every reply that follows it. */
export async function deleteSessionMessage(
  id: string,
  messageId: string,
): Promise<SessionDetail> {
  const data = await request<{ session: SessionDetail }>(
    `/api/sessions/${encodeURIComponent(id)}/messages/${encodeURIComponent(messageId)}`,
    { method: "DELETE" },
  );
  return data.session;
}

export async function setMessagePinned(
  id: string,
  messageId: string,
  pinned: boolean,
): Promise<SessionDetail> {
  const data = await request<{ session: SessionDetail }>(
    `/api/sessions/${encodeURIComponent(id)}/messages/${encodeURIComponent(messageId)}/pin`,
    { method: "PUT", body: JSON.stringify({ pinned }) },
  );
  return data.session;
}

/** Generate a new character reply as a sibling of the given message. */
export async function regenerateSessionMessage(
  id: string,
  messageId: string,
): Promise<SessionDetail> {
  const data = await request<{ session: SessionDetail; ink?: InkState }>(
    `/api/sessions/${encodeURIComponent(id)}/messages/${encodeURIComponent(messageId)}/regenerate`,
    { method: "POST" },
  );
  applyInkState(data.ink);
  return data.session;
}

/**
 * Switch the session to the branch containing `messageId`. `branch` follows the
 * newest child down to a leaf; `message` stops on the message itself.
 */
export async function setActiveMessage(
  id: string,
  messageId: string,
  target: "branch" | "message" = "branch",
): Promise<SessionDetail> {
  const data = await request<{ session: SessionDetail }>(
    `/api/sessions/${encodeURIComponent(id)}/active`,
    { method: "POST", body: JSON.stringify({ messageId, target }) },
  );
  return data.session;
}

export async function archiveSession(id: string): Promise<void> {
  await request(`/api/sessions/${encodeURIComponent(id)}/archive`, {
    method: "POST",
  });
}

/** Permanently delete a session and all of its messages. */
export async function deleteSession(id: string): Promise<void> {
  await request(`/api/sessions/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

/** Re-capture the current bot and lorebook into an existing session's snapshot. */
export async function refreshSessionSnapshot(
  id: string,
): Promise<SessionDetail> {
  const data = await request<{ session: SessionDetail }>(
    `/api/sessions/${encodeURIComponent(id)}/refresh`,
    { method: "POST" },
  );
  return data.session;
}

/**
 * Replace this session's definition overrides. Pass `null` to clear them and
 * restore the snapshot's original definitions.
 */
export async function setSessionOverrides(
  id: string,
  overrides: BotDefinitionOverrides | null,
): Promise<SessionDetail> {
  const data = await request<{ session: SessionDetail }>(
    `/api/sessions/${encodeURIComponent(id)}/overrides`,
    { method: "PUT", body: JSON.stringify({ overrides }) },
  );
  return data.session;
}

/** Best-effort delete of a just-uploaded file that never got attached. */
export async function deleteUpload(key: string): Promise<void> {
  await request("/api/uploads/delete", {
    method: "POST",
    body: JSON.stringify({ key }),
  }).catch(() => undefined);
}
