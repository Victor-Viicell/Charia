import type { BehaviorSettings } from "./behavior";
import type {
  BotFormValues,
  LorebookEntry,
  LorebookFormValues,
  LorebookSettings,
  Persona,
  PersonaFormValues,
} from "./schemas";

export type { Persona } from "./schemas";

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
  /** Greeting variations keyed by language. */
  greetings: Record<
    string,
    { greetings: { text: string; label: string }[]; default: number }
  >;
  behavior: Record<string, string>;
  customInstruction: string;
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
  } | null;
}

export type ChatMessageRole = "user" | "assistant" | "system";

export interface SessionBotSummary {
  id: string;
  slug: string;
  name: string;
  avatarUrl: string | null;
  inChatName: string;
}

export interface SessionLorebookSummary {
  id: string;
  slug: string;
  name: string;
  avatarUrl: string | null;
}

export interface SessionMessage {
  id: string;
  role: ChatMessageRole;
  content: string;
  createdAt: number;
}

export interface SessionSummary {
  id: string;
  bot: SessionBotSummary;
  lorebook: SessionLorebookSummary | null;
  messageCount: number;
  lastMessage: string;
  snapshotAt: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface SessionBotSnapshot {
  tagline: string;
  inChatName: string;
  description: string;
  scenario: string;
  behavior?: Partial<BehaviorSettings>;
  customInstruction?: string;
  capturedAt: number;
}

/** Session-local definition overrides layered over the bot snapshot. */
export interface BotDefinitionOverrides {
  inChatName?: string;
  description?: string;
  scenario?: string;
  behavior?: Partial<BehaviorSettings>;
  customInstruction?: string;
}

export interface SessionDetail extends SessionSummary {
  messages: SessionMessage[];
  /** Frozen bot copy the session reads from (used for the character bio). */
  botSnapshot: SessionBotSnapshot | null;
  /** Definition overrides for this session; null when using the snapshot as-is. */
  botOverrides: BotDefinitionOverrides | null;
}

class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    credentials: "include",
    ...init,
    headers: {
      ...(init?.body ? { "content-type": "application/json" } : {}),
      ...init?.headers,
    },
  });

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      (data && typeof data.error === "string" && data.error) ||
      `Request failed (${response.status})`;
    throw new ApiError(message, response.status);
  }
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

/** The signed-in user's saved personas, oldest first. */
export async function fetchPersonas(): Promise<Persona[]> {
  const data = await request<{ personas: Persona[] }>("/api/personas");
  return data.personas;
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

export async function fetchSessions(): Promise<SessionSummary[]> {
  const data = await request<{ sessions: SessionSummary[] }>("/api/sessions");
  return data.sessions;
}

/** Open the caller's existing session for a bot, or create one with its greeting. */
export async function openSession(
  botSlug: string,
): Promise<{ session: SessionDetail; created: boolean }> {
  return request<{ session: SessionDetail; created: boolean }>("/api/sessions", {
    method: "POST",
    body: JSON.stringify({ botSlug }),
  });
}

export async function fetchSession(id: string): Promise<SessionDetail> {
  const data = await request<{ session: SessionDetail }>(
    `/api/sessions/${encodeURIComponent(id)}`,
  );
  return data.session;
}

export async function sendSessionMessage(
  id: string,
  content: string,
): Promise<SessionMessage> {
  const data = await request<{ message: SessionMessage }>(
    `/api/sessions/${encodeURIComponent(id)}/messages`,
    { method: "POST", body: JSON.stringify({ content }) },
  );
  return data.message;
}

export async function archiveSession(id: string): Promise<void> {
  await request(`/api/sessions/${encodeURIComponent(id)}/archive`, {
    method: "POST",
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

export { ApiError };
