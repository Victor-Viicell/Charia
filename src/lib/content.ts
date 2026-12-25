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

/** Best-effort delete of a just-uploaded file that never got attached. */
export async function deleteUpload(key: string): Promise<void> {
  await request("/api/uploads/delete", {
    method: "POST",
    body: JSON.stringify({ key }),
  }).catch(() => undefined);
}

export { ApiError };
