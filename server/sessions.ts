import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";

import {
  DEFAULT_PERSONA_BEHAVIOR,
  behaviorSchema,
  normalizeBehavior,
  personaBehaviorSnippets,
} from "../src/lib/behavior.js";
import {
  SAWTOOTH_PRUNE_TARGET_TOKENS,
  calculateInkCost,
  getInkTierConfig,
  type InkTierConfig,
  type InkTierId,
} from "../src/lib/ink.js";

import { bannedGate } from "./account-status.js";
import { auth } from "./auth.js";
import { db } from "./db/drizzle.js";
import {
  bots,
  chatMessages,
  chatSessions,
  lorebooks,
  personas,
  user,
  type BotRow,
  type BotDefinitionOverrides,
  type BotSnapshot,
  type ChatAttachment,
  type ChatMessageRole,
  type ChatMessageRow,
  type ChatSessionRow,
  type GreetingsByLanguage,
  type LorebookRow,
  type LorebookSnapshot,
  type SessionMemory,
  type SessionSettings,
} from "./db/schema.js";
import { json, readJson } from "./http.js";
import {
  chargeInkFromRawUsage,
  consumeGenerationRateLimit,
  getInkStateForUser,
  rateLimitResponse,
  requireInk,
} from "./ink.js";
import {
  assembleSessionPromptMessages,
  buildSessionPromptParts,
  type PromptMessage,
} from "./session-prompt.js";
import { sseResponse } from "./sse.js";
import {
  acquireDeepSeekSlot,
  deepseekUserId,
} from "./deepseek-gate.js";
import { readByokRequest } from "./byok.js";
import { loadPersonaDefaults } from "./persona-defaults.js";
import { getUserProviderKey } from "./secrets.js";
import { countTokens } from "./tokens.js";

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

export interface SessionMessage {
  id: string;
  parentId: string | null;
  role: ChatMessageRole;
  content: string;
  attachments: ChatAttachment[];
  pinned: boolean;
  createdAt: number;
}

export interface SessionSummary {
  id: string;
  bot: SessionBotSummary;
  lorebooks: SessionLorebookSummary[];
  /** Session this one branched from, when started from another session. */
  parentSessionId: string | null;
  /** Optional display title from the session settings. */
  title: string;
  messageCount: number;
  lastMessage: string;
  /** When the session's bot/lorebook snapshot was captured. */
  snapshotAt: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface SessionDetail extends SessionSummary {
  messages: SessionMessage[];
  /** Message the active branch currently ends on. */
  activeLeafId: string | null;
  botSnapshot: BotSnapshot | null;
  botOverrides: BotDefinitionOverrides | null;
  lorebookSnapshots: LorebookSnapshot[];
  memory: SessionMemory | null;
  settings: SessionSettings;
}

async function currentUserId(request: Request): Promise<string | null> {
  const session = await auth.api.getSession({ headers: request.headers });
  return session?.user?.id ?? null;
}

function botSummaryFromRow(row: BotRow): SessionBotSummary {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    avatarUrl: row.avatarUrl,
    inChatName: row.inChatName,
    nsfw: row.nsfw,
  };
}

function botSummary(
  session: ChatSessionRow,
  fallback: BotRow | null,
): SessionBotSummary {
  const snapshot = session.botSnapshot;
  if (snapshot) {
    return {
      id: snapshot.id,
      slug: snapshot.slug,
      name: snapshot.name,
      avatarUrl: snapshot.avatarUrl,
      inChatName: snapshot.inChatName,
      nsfw: Boolean(snapshot.nsfw),
    };
  }
  if (fallback) return botSummaryFromRow(fallback);
  return {
    id: session.botId,
    slug: "",
    name: "Deleted bot",
    avatarUrl: null,
    inChatName: "",
    nsfw: false,
  };
}

function lorebookSnapshotsOf(session: ChatSessionRow): LorebookSnapshot[] {
  if (session.lorebookSnapshots?.length) return session.lorebookSnapshots;
  return session.lorebookSnapshot ? [session.lorebookSnapshot] : [];
}

function lorebooksSummary(session: ChatSessionRow): SessionLorebookSummary[] {
  return lorebookSnapshotsOf(session).map((snapshot) => ({
    id: snapshot.id,
    slug: snapshot.slug,
    name: snapshot.name,
    avatarUrl: snapshot.avatarUrl,
  }));
}

/** The reader's default persona, if they marked one. */
async function defaultPersonaId(userId: string): Promise<string | null> {
  const [row] = await db
    .select({ id: personas.id })
    .from(personas)
    .where(and(eq(personas.userId, userId), eq(personas.isDefault, true)))
    .limit(1);
  return row?.id ?? null;
}

function toMessage(row: ChatMessageRow): SessionMessage {
  return {
    id: row.id,
    parentId: row.parentId ?? null,
    role: row.role,
    content: row.content,
    attachments: row.attachments ?? [],
    pinned: Boolean(row.pinned),
    createdAt: row.createdAt.getTime(),
  };
}

function compareMessages(a: ChatMessageRow, b: ChatMessageRow): number {
  return a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id);
}

/** The linear path from the active leaf back to a root. */
function activePath(
  messages: ChatMessageRow[],
  activeLeafId: string | null,
): ChatMessageRow[] {
  if (messages.length === 0) return [];
  const byId = new Map(messages.map((message) => [message.id, message]));
  let current = activeLeafId ? byId.get(activeLeafId) : undefined;
  if (!current) {
    current = [...messages].sort(compareMessages).at(-1);
  }
  const path: ChatMessageRow[] = [];
  const seen = new Set<string>();
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    path.push(current);
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  return path.reverse();
}

function resolveActiveLeafId(
  messages: ChatMessageRow[],
  preferred: string | null,
): string | null {
  if (messages.length === 0) return null;
  if (preferred && messages.some((message) => message.id === preferred)) {
    return preferred;
  }
  return [...messages].sort(compareMessages).at(-1)?.id ?? null;
}

/**
 * Pick which language's greetings open a session: the viewer's preferred
 * language when the bot has greetings for it, otherwise the bot's first
 * configured language that has greetings.
 */
function greetingLanguage(
  byLanguage: GreetingsByLanguage,
  languages: string[],
  preferredLanguage?: string | null,
): string | undefined {
  const hasGreetings = (language: string) => {
    const entry = byLanguage[language];
    return Boolean(
      entry &&
        Array.isArray(entry.greetings) &&
        entry.greetings.some((greeting) => greeting?.text?.trim()),
    );
  };
  const candidates: (string | undefined)[] = [
    preferredLanguage?.trim(),
    ...languages,
    ...Object.keys(byLanguage),
  ];
  return candidates.find(
    (language): language is string =>
      typeof language === "string" && hasGreetings(language),
  );
}

/** Greetings for one chosen language, ready to build root branches. */
interface PickedGreetings {
  language: string | undefined;
  texts: string[];
  defaultText: string | undefined;
}

/** Pick a language's greeting texts, deduplicated, plus its default greeting. */
function pickGreetings(
  byLanguage: GreetingsByLanguage,
  languages: string[],
  preferredLanguage?: string | null,
): PickedGreetings {
  const language = greetingLanguage(byLanguage, languages, preferredLanguage);
  const entry = language ? byLanguage[language] : undefined;
  const texts: string[] = [];
  const seen = new Set<string>();
  let defaultText: string | undefined;

  if (entry && Array.isArray(entry.greetings)) {
    const preferred = Math.min(
      Math.max(Number.isFinite(entry.default) ? entry.default : 0, 0),
      Math.max(entry.greetings.length - 1, 0),
    );
    defaultText = entry.greetings[preferred]?.text?.trim();
    for (const greeting of entry.greetings) {
      const text = greeting?.text?.trim();
      if (!text || seen.has(text)) continue;
      seen.add(text);
      texts.push(text);
    }
  }

  return { language, texts, defaultText };
}

/**
 * Collect the chosen language's greeting variations as root branches. The
 * language's default greeting opens the session.
 */
function greetingRows(
  sessionId: string,
  bot: Pick<BotRow, "greetings" | "languages">,
  at: Date,
  preferredLanguage?: string | null,
): {
  rows: ChatMessageRow[];
  activeLeafId: string | null;
  language: string | undefined;
} {
  const picked = pickGreetings(
    bot.greetings ?? {},
    bot.languages ?? [],
    preferredLanguage,
  );
  const defaultIndex = Math.max(
    0,
    picked.defaultText ? picked.texts.indexOf(picked.defaultText) : 0,
  );

  const rows: ChatMessageRow[] = picked.texts.map((text, index) => ({
    id: crypto.randomUUID(),
    sessionId,
    parentId: null,
    role: "assistant",
    content: text,
    attachments: null,
    pinned: false,
    createdAt: new Date(at.getTime() + index),
  }));

  return {
    rows,
    activeLeafId: rows[defaultIndex]?.id ?? rows[0]?.id ?? null,
    language: picked.language,
  };
}

/**
 * Every configured greeting text across languages. Session-root rows with one
 * of these texts are alternative openings, not swipe variants.
 */
function greetingTextSet(
  session: Pick<ChatSessionRow, "botSnapshot">,
  bot: Pick<BotRow, "greetings"> | null,
): Set<string> {
  const texts = new Set<string>();
  for (const byLanguage of [session.botSnapshot?.greetings, bot?.greetings]) {
    if (!byLanguage) continue;
    for (const entry of Object.values(byLanguage)) {
      for (const greeting of entry?.greetings ?? []) {
        const text = greeting?.text?.trim();
        if (text) texts.add(text);
      }
    }
  }
  return texts;
}

function snapshotBot(bot: BotRow, capturedAt: Date): BotSnapshot {
  return {
    id: bot.id,
    slug: bot.slug,
    name: bot.name,
    tagline: bot.tagline,
    inChatName: bot.inChatName,
    avatarUrl: bot.avatarUrl,
    description: bot.description,
    scenario: bot.scenario,
    greetings: bot.greetings ?? {},
    behavior: bot.behavior ?? {},
    customInstruction: bot.customInstruction,
    postHistoryInstruction: bot.postHistoryInstruction ?? "",
    systemPrompt: bot.systemPrompt,
    languages: bot.languages ?? [],
    translations: bot.translations ?? {},
    tags: bot.tags ?? [],
    nsfw: bot.nsfw,
    createdAt: bot.createdAt.getTime(),
    updatedAt: bot.updatedAt.getTime(),
    capturedAt: capturedAt.getTime(),
  };
}

function snapshotLorebook(
  book: LorebookRow,
  capturedAt: Date,
): LorebookSnapshot {
  return {
    id: book.id,
    slug: book.slug,
    name: book.name,
    summary: book.summary,
    avatarUrl: book.avatarUrl,
    languages: book.languages ?? [],
    translations: book.translations ?? {},
    entries: book.entries ?? [],
    scanDepth: book.scanDepth,
    tokenBudget: book.tokenBudget,
    recursive: book.recursive,
    createdAt: book.createdAt.getTime(),
    updatedAt: book.updatedAt.getTime(),
    capturedAt: capturedAt.getTime(),
  };
}

/**
 * Freeze the current bot record and every linked lorebook for a session.
 * Later edits stay out of the session until `refreshSessionSnapshot`.
 */
async function captureSnapshots(
  bot: BotRow,
  capturedAt: Date,
): Promise<{
  botSnapshot: BotSnapshot;
  lorebookSnapshot: LorebookSnapshot | null;
  lorebookSnapshots: LorebookSnapshot[];
}> {
  const ids = (
    bot.lorebookIds?.length
      ? bot.lorebookIds
      : bot.lorebookId
        ? [bot.lorebookId]
        : []
  ).filter(Boolean);

  const lorebookSnapshots: LorebookSnapshot[] = [];
  if (ids.length > 0) {
    const books = await db
      .select()
      .from(lorebooks)
      .where(inArray(lorebooks.id, ids));
    const byId = new Map(books.map((book) => [book.id, book]));
    for (const id of ids) {
      const book = byId.get(id);
      if (book) lorebookSnapshots.push(snapshotLorebook(book, capturedAt));
    }
  }
  return {
    botSnapshot: snapshotBot(bot, capturedAt),
    lorebookSnapshot: lorebookSnapshots[0] ?? null,
    lorebookSnapshots,
  };
}

/** Snapshot a persona's linked lorebooks so they join the session's World Info. */
async function personaLinkedLorebooks(
  ids: string[] | null | undefined,
): Promise<LorebookSnapshot[]> {
  const unique = [...new Set((ids ?? []).filter(Boolean))];
  if (unique.length === 0) return [];
  const books = await db
    .select()
    .from(lorebooks)
    .where(inArray(lorebooks.id, unique));
  const byId = new Map(books.map((book) => [book.id, book]));
  const capturedAt = new Date();
  const snapshots: LorebookSnapshot[] = [];
  for (const id of unique) {
    const book = byId.get(id);
    if (book) snapshots.push(snapshotLorebook(book, capturedAt));
  }
  return snapshots;
}

async function messagesFor(sessionId: string): Promise<ChatMessageRow[]> {
  return db
    .select()
    .from(chatMessages)
    .where(eq(chatMessages.sessionId, sessionId))
    .orderBy(asc(chatMessages.createdAt), asc(chatMessages.id));
}

function summaryFromSession(
  session: ChatSessionRow,
  bot: BotRow | null,
  messageCount: number,
  lastMessage: string,
): SessionSummary {
  return {
    id: session.id,
    bot: botSummary(session, bot),
    lorebooks: lorebooksSummary(session),
    parentSessionId: session.parentSessionId ?? null,
    title: session.settings?.title ?? "",
    messageCount,
    lastMessage,
    snapshotAt: session.botSnapshot?.capturedAt ?? null,
    createdAt: session.createdAt.getTime(),
    updatedAt: session.updatedAt.getTime(),
  };
}

function normalizeMemory(value: unknown): SessionMemory | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }
  const record = value as Record<string, unknown>;
  const summary = typeof record.summary === "string" ? record.summary : "";
  const prunedThroughId =
    typeof record.prunedThroughId === "string" &&
    record.prunedThroughId.length > 0
      ? record.prunedThroughId
      : null;
  if (!summary.trim() && !prunedThroughId) return null;
  return {
    summary,
    messageCount:
      typeof record.messageCount === "number" &&
      Number.isFinite(record.messageCount)
        ? Math.max(0, Math.trunc(record.messageCount))
        : 0,
    ...(prunedThroughId ? { prunedThroughId } : {}),
    updatedAt:
      typeof record.updatedAt === "number" && Number.isFinite(record.updatedAt)
        ? record.updatedAt
        : Date.now(),
  };
}

async function sessionDetail(
  session: ChatSessionRow,
  bot: BotRow | null,
): Promise<SessionDetail> {
  const rows = await messagesFor(session.id);
  const activeLeafId = resolveActiveLeafId(rows, session.activeLeafId ?? null);
  const path = activePath(rows, activeLeafId);
  return {
    ...summaryFromSession(
      session,
      bot,
      path.length,
      path.at(-1)?.content ?? "",
    ),
    messages: [...rows].sort(compareMessages).map(toMessage),
    activeLeafId,
    botSnapshot: session.botSnapshot ?? null,
    botOverrides: session.botOverrides ?? null,
    lorebookSnapshots: lorebookSnapshotsOf(session),
    memory: normalizeMemory(session.memory),
    settings: session.settings ?? {},
  };
}

/** `GET /api/sessions` — the signed-in user's active sessions, most recent first. */
export async function listSessions(request: Request): Promise<Response> {
  const userId = await currentUserId(request);
  if (!userId) return json({ error: "Sign in to view your sessions." }, 401);

  const botId = new URL(request.url).searchParams.get("botId")?.trim();
  const conditions = [
    eq(chatSessions.userId, userId),
    isNull(chatSessions.archivedAt),
  ];
  if (botId) conditions.push(eq(chatSessions.botId, botId));

  const rows = await db
    .select({ session: chatSessions, bot: bots })
    .from(chatSessions)
    .leftJoin(bots, eq(chatSessions.botId, bots.id))
    .where(and(...conditions))
    .orderBy(desc(chatSessions.updatedAt))
    .limit(100);

  if (rows.length === 0) return json({ sessions: [] });

  const ids = rows.map((row) => row.session.id);
  const allMessages = await db
    .select()
    .from(chatMessages)
    .where(inArray(chatMessages.sessionId, ids))
    .orderBy(asc(chatMessages.createdAt), asc(chatMessages.id));

  const bySession = new Map<string, ChatMessageRow[]>();
  for (const message of allMessages) {
    const list = bySession.get(message.sessionId) ?? [];
    list.push(message);
    bySession.set(message.sessionId, list);
  }

  const sessions: SessionSummary[] = rows.map((row) => {
    const sessionMessages = bySession.get(row.session.id) ?? [];
    const leafId = resolveActiveLeafId(
      sessionMessages,
      row.session.activeLeafId ?? null,
    );
    const path = activePath(sessionMessages, leafId);
    return summaryFromSession(
      row.session,
      row.bot,
      path.length,
      path.at(-1)?.content ?? "",
    );
  });

  return json({ sessions });
}

const openSchema = z.object({
  botSlug: z.string().trim().min(1).max(200),
  /** Viewer's preferred language; picks which greetings open the session. */
  language: z.string().trim().max(64).optional(),
});

/**
 * `POST /api/sessions` — open the caller's existing session for a bot, or start
 * one with the bot's greeting. Visiting the bot detail page again reuses the
 * same session instead of creating duplicates.
 */
export async function openSession(request: Request): Promise<Response> {
  const userId = await currentUserId(request);
  if (!userId) return json({ error: "Sign in to chat with a bot." }, 401);

  const parsed = openSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return json(
      { error: parsed.error.issues[0]?.message ?? "Missing bot." },
      400,
    );
  }

  const [bot] = await db
    .select()
    .from(bots)
    .where(eq(bots.slug, parsed.data.botSlug))
    .limit(1);
  if (!bot) return json({ error: "Bot not found." }, 404);
  if (bot.visibility === "private" && bot.ownerId !== userId) {
    return json({ error: "Bot not found." }, 404);
  }

  const now = new Date();
  const findExisting = async () => {
    const [existing] = await db
      .select()
      .from(chatSessions)
      .where(
        and(
          eq(chatSessions.userId, userId),
          eq(chatSessions.botId, bot.id),
          isNull(chatSessions.archivedAt),
        ),
      )
      .orderBy(desc(chatSessions.updatedAt))
      .limit(1);
    return existing ?? null;
  };

  let existing = await findExisting();

  if (existing) {
    // Reopening keeps the existing snapshot; only sessions created before
    // snapshotting existed get one filled in now.
    const patch: {
      archivedAt: null;
      updatedAt: Date;
      botSnapshot?: BotSnapshot;
      lorebookSnapshot?: LorebookSnapshot | null;
      lorebookSnapshots?: LorebookSnapshot[];
      activeLeafId?: string | null;
    } = { archivedAt: null, updatedAt: now };
    if (!existing.botSnapshot) {
      const snapshots = await captureSnapshots(bot, now);
      patch.botSnapshot = snapshots.botSnapshot;
      patch.lorebookSnapshot = snapshots.lorebookSnapshot;
      patch.lorebookSnapshots = snapshots.lorebookSnapshots;
    }
    if (!existing.activeLeafId) {
      const rows = await messagesFor(existing.id);
      const leafId = resolveActiveLeafId(rows, null);
      if (leafId) patch.activeLeafId = leafId;
    }
    const [updated] = await db
      .update(chatSessions)
      .set(patch)
      .where(eq(chatSessions.id, existing.id))
      .returning();
    const session = updated ?? existing;
    return json({ session: await sessionDetail(session, bot), created: false });
  }

  const snapshots = await captureSnapshots(bot, now);
  const id = crypto.randomUUID();
  const greetings = greetingRows(id, bot, now, parsed.data.language);
  const initialSettings: SessionSettings = {};
  if (greetings.language) initialSettings.language = greetings.language;
  const defaultPersona = await defaultPersonaId(userId);
  if (defaultPersona) initialSettings.personaId = defaultPersona;
  let created: ChatSessionRow | undefined;
  try {
    [created] = await db
      .insert(chatSessions)
      .values({
        id,
        userId,
        botId: bot.id,
        botSnapshot: snapshots.botSnapshot,
        lorebookSnapshot: snapshots.lorebookSnapshot,
        lorebookSnapshots: snapshots.lorebookSnapshots,
        settings:
          Object.keys(initialSettings).length > 0 ? initialSettings : null,
        activeLeafId: greetings.activeLeafId,
        createdAt: now,
        updatedAt: now,
      })
      .returning();
  } catch {
    // A concurrent request may have created an active session between our
    // lookup and insert; reuse it instead of failing the open.
    existing = await findExisting();
    if (!existing) {
      return json({ error: "Could not start the session. Try again." }, 500);
    }
    let session = existing;
    if (!session.botSnapshot) {
      const [updated] = await db
        .update(chatSessions)
        .set({
          botSnapshot: snapshots.botSnapshot,
          lorebookSnapshot: snapshots.lorebookSnapshot,
          lorebookSnapshots: snapshots.lorebookSnapshots,
        })
        .where(eq(chatSessions.id, session.id))
        .returning();
      if (updated) session = updated;
    }
    return json({ session: await sessionDetail(session, bot), created: false });
  }

  if (!created) {
    return json({ error: "Could not start the session. Try again." }, 500);
  }

  if (greetings.rows.length > 0) {
    await db.insert(chatMessages).values(greetings.rows);
  }

  return json(
    { session: await sessionDetail(created, bot), created: true },
    201,
  );
}

const newSchema = z.object({
  /** Viewer's preferred language; picks which greetings open the session. */
  language: z.string().trim().max(64).optional(),
});


/**
 * `POST /api/sessions/:id/new` — start a fresh session with the same bot,
 * branching it under the current session so the tree view can show lineage.
 */
export async function newSession(
  request: Request,
  id: string,
): Promise<Response> {
  const userId = await currentUserId(request);
  if (!userId) {
    return json({ error: "Sign in to start a new session." }, 401);
  }

  const [current] = await db
    .select()
    .from(chatSessions)
    .where(eq(chatSessions.id, id))
    .limit(1);
  if (!current || current.userId !== userId) {
    return json({ error: "Session not found." }, 404);
  }

  const [bot] = await db
    .select()
    .from(bots)
    .where(eq(bots.id, current.botId))
    .limit(1);

  const now = new Date();
  let snapshots: {
    botSnapshot: BotSnapshot;
    lorebookSnapshot: LorebookSnapshot | null;
    lorebookSnapshots: LorebookSnapshot[];
  };
  if (bot) {
    snapshots = await captureSnapshots(bot, now);
  } else if (current.botSnapshot) {
    const lorebookSnapshots = lorebookSnapshotsOf(current);
    snapshots = {
      botSnapshot: current.botSnapshot,
      lorebookSnapshot: lorebookSnapshots[0] ?? null,
      lorebookSnapshots,
    };
  } else {
    return json({ error: "Bot not found." }, 404);
  }

  const newId = crypto.randomUUID();
  const body = newSchema.safeParse((await readJson(request)) ?? {});
  const greetings = greetingRows(
    newId,
    bot ?? snapshots.botSnapshot,
    now,
    body.success ? body.data.language : undefined,
  );
  const nextPersonaId =
    current.settings?.personaId ?? (await defaultPersonaId(userId));
  const inheritedSettings: SessionSettings = {
    ...(nextPersonaId ? { personaId: nextPersonaId } : {}),
    ...(greetings.language ? { language: greetings.language } : {}),
  };
  const [created] = await db
    .insert(chatSessions)
    .values({
      id: newId,
      userId,
      botId: current.botId,
      parentSessionId: current.id,
      botSnapshot: snapshots.botSnapshot,
      lorebookSnapshot: snapshots.lorebookSnapshot,
      lorebookSnapshots: snapshots.lorebookSnapshots,
      settings: Object.keys(inheritedSettings).length > 0 ? inheritedSettings : null,
      activeLeafId: greetings.activeLeafId,
      createdAt: now,
      updatedAt: now,
    })
    .returning();
  if (!created) {
    return json({ error: "Could not start a new session. Try again." }, 500);
  }

  if (greetings.rows.length > 0) {
    await db.insert(chatMessages).values(greetings.rows);
  }

  return json(
    { session: await sessionDetail(created, bot ?? null), created: true },
    201,
  );
}

const forkSchema = z.object({
  /** Message to fork through; defaults to the active leaf. */
  messageId: z.string().trim().min(1).max(120).optional(),
});

/**
 * `POST /api/sessions/:id/fork` — clone the conversation up to a message into a
 * new branch session, leaving the original timeline untouched.
 */
export async function forkSession(
  request: Request,
  id: string,
): Promise<Response> {
  const userId = await currentUserId(request);
  if (!userId) {
    return json({ error: "Sign in to fork this session." }, 401);
  }

  const owned = await ownedSession(id, userId);
  if (!owned) return json({ error: "Session not found." }, 404);

  const body = forkSchema.safeParse((await readJson(request)) ?? {});
  if (!body.success) {
    return json({ error: "Invalid fork request." }, 400);
  }

  const rows = await messagesFor(owned.session.id);
  const leafId =
    body.data.messageId ??
    resolveActiveLeafId(rows, owned.session.activeLeafId ?? null);
  if (!leafId) {
    return json({ error: "There is no message to fork from yet." }, 400);
  }
  const target = rows.find((message) => message.id === leafId);
  if (!target) return json({ error: "Message not found." }, 404);

  const path = activePath(rows, target.id);
  if (path.length === 0) {
    return json({ error: "There is no message to fork from yet." }, 400);
  }

  const now = new Date();
  let botSnapshot = owned.session.botSnapshot;
  let lorebookSnapshots = lorebookSnapshotsOf(owned.session);
  if (!botSnapshot && owned.bot) {
    const captured = await captureSnapshots(owned.bot, now);
    botSnapshot = captured.botSnapshot;
    lorebookSnapshots = captured.lorebookSnapshots;
  }
  if (!botSnapshot) {
    return json({ error: "Bot snapshot unavailable for this session." }, 400);
  }

  const newId = crypto.randomUUID();
  const settings: SessionSettings = { ...(owned.session.settings ?? {}) };
  if (settings.title?.trim()) {
    settings.title = `${settings.title.trim()} (fork)`;
  }

  const cloned: ChatMessageRow[] = [];
  const idMap = new Map<string, string>();
  for (let index = 0; index < path.length; index += 1) {
    const message = path[index];
    if (!message) continue;
    const nextId = crypto.randomUUID();
    const parentId = message.parentId
      ? (idMap.get(message.parentId) ?? null)
      : null;
    idMap.set(message.id, nextId);
    cloned.push({
      ...message,
      id: nextId,
      sessionId: newId,
      parentId,
      createdAt: new Date(now.getTime() + index),
    });
  }

  const [created] = await db
    .insert(chatSessions)
    .values({
      id: newId,
      userId,
      botId: owned.session.botId,
      parentSessionId: owned.session.id,
      botSnapshot,
      lorebookSnapshot: lorebookSnapshots[0] ?? null,
      lorebookSnapshots,
      botOverrides: owned.session.botOverrides ?? null,
      settings: Object.keys(settings).length > 0 ? settings : null,
      activeLeafId: idMap.get(target.id) ?? null,
      createdAt: now,
      updatedAt: now,
    })
    .returning();
  if (!created) {
    return json({ error: "Could not fork this session. Try again." }, 500);
  }

  if (cloned.length > 0) {
    await db.insert(chatMessages).values(cloned);
  }

  return json(
    { session: await sessionDetail(created, owned.bot), created: true },
    201,
  );
}

/** `GET /api/sessions/:id` — one session and its messages. */
export async function getSession(
  request: Request,
  id: string,
): Promise<Response> {
  const userId = await currentUserId(request);
  if (!userId) return json({ error: "Sign in to view this session." }, 401);

  const [row] = await db
    .select({ session: chatSessions, bot: bots })
    .from(chatSessions)
    .leftJoin(bots, eq(chatSessions.botId, bots.id))
    .where(eq(chatSessions.id, id))
    .limit(1);

  if (!row || row.session.userId !== userId) {
    return json({ error: "Session not found." }, 404);
  }

  return json({ session: await sessionDetail(row.session, row.bot) });
}

const attachmentSchema = z.object({
  url: z.url(),
  name: z.string().trim().min(1).max(200),
  type: z.string().trim().min(1).max(100),
  size: z.number().int().nonnegative().optional(),
  key: z.string().trim().max(512).optional(),
});

const messageSchema = z.object({
  content: z.string().trim().max(8000).default(""),
  attachments: z.array(attachmentSchema).max(4).optional(),
});

/**
 * Stream an assistant reply as Server-Sent Events: `meta` (saved user +
 * placeholder ids), `delta` (text chunks), then `done` (final session).
 * Partial text is saved when the reader stops generation.
 */
function streamAssistantReply(
  request: Request,
  userId: string,
  session: ChatSessionRow,
  updatedSession: ChatSessionRow,
  bot: BotRow | null,
  userRow: ChatMessageRow | null,
  replyParentId: string | null,
  prepared: PreparedAssistantRequest | { error: string },
): Response {
  const encoder = new TextEncoder();
  const assistantId = crypto.randomUUID();
  const assistantCreatedAt = new Date();
  let cancelled = false;
  let upstreamAbort: AbortController | null = null;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        if (cancelled) return;
        try {
          controller.enqueue(
            encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`),
          );
        } catch {
          cancelled = true;
        }
      };

      let finalSession = updatedSession;
      let generationError: string | undefined;
      try {
        send("meta", {
          ...(userRow ? { user: toMessage(userRow) } : {}),
          assistantId,
          assistantCreatedAt: assistantCreatedAt.getTime(),
          replyParentId,
          continued: !userRow,
        });

        if ("error" in prepared) {
          generationError = prepared.error;
        } else {
          const abort = new AbortController();
          upstreamAbort = abort;
          const onAbort = () => abort.abort();
          if (request.signal.aborted) abort.abort();
          else request.signal.addEventListener("abort", onAbort);

          const result = await requestChatCompletionStream(
            prepared.provider.provider,
            prepared.provider.key,
            prepared.messages,
            {
              temperature: 0.9,
              maxTokens: prepared.maxTokens,
              signal: abort.signal,
              onDelta: (text) => send("delta", { text }),
              userId,
              tier: prepared.tier.id,
            },
          );
          request.signal.removeEventListener("abort", onAbort);
          await chargeCompletion(userId, result, prepared);

          if (result.error) generationError = result.error;
          const replyText = result.text.trim();
          if (replyText) {
            const assistantRow: ChatMessageRow = {
              id: assistantId,
              sessionId: session.id,
              parentId: replyParentId,
              role: "assistant",
              content: replyText,
              attachments: null,
              pinned: false,
              createdAt: assistantCreatedAt,
            };
            await db.insert(chatMessages).values(assistantRow);
            const [withReply] = await db
              .update(chatSessions)
              .set({
                archivedAt: null,
                updatedAt: assistantCreatedAt,
                activeLeafId: assistantId,
              })
              .where(eq(chatSessions.id, session.id))
              .returning();
            if (withReply) finalSession = withReply;
          }
        }
      } catch {
        generationError =
          generationError ??
          "Could not generate the character's reply. Try again.";
      } finally {
        try {
          const detail = await sessionDetail(finalSession, bot);
          const ink = await getInkStateForUser(userId).catch(() => null);
          send("done", {
            session: detail,
            ...(generationError ? { generationError } : {}),
            ...(ink ? { ink } : {}),
          });
        } catch {
          // The reader may already be gone; nothing left to report.
        }
        if (!cancelled) {
          try {
            controller.close();
          } catch {
            // Already closed.
          }
        }
      }
    },
    cancel() {
      cancelled = true;
      upstreamAbort?.abort();
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    },
  });
}

/** `POST /api/sessions/:id/messages` — append a user message to the session. */
export async function sendMessage(
  request: Request,
  id: string,
): Promise<Response> {
  const userId = await currentUserId(request);
  if (!userId) return json({ error: "Sign in to send a message." }, 401);

  const [session] = await db
    .select()
    .from(chatSessions)
    .where(eq(chatSessions.id, id))
    .limit(1);
  if (!session || session.userId !== userId) {
    return json({ error: "Session not found." }, 404);
  }

  const parsed = messageSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return json(
      { error: parsed.error.issues[0]?.message ?? "Message cannot be empty." },
      400,
    );
  }

  const content = parsed.data.content;
  const attachments = parsed.data.attachments ?? null;
  // Empty submissions (no text, no attachments) act as "continue": ask the
  // bot to reply from the existing history without adding a user message.
  const isContinue = !content && (attachments?.length ?? 0) === 0;
  const now = new Date();
  const existingMessages = await messagesFor(session.id);
  const parentId = resolveActiveLeafId(
    existingMessages,
    session.activeLeafId ?? null,
  );
  if (isContinue && !parentId) {
    return json({ error: "There is nothing to continue from." }, 400);
  }
  const row: ChatMessageRow = {
    id: crypto.randomUUID(),
    sessionId: session.id,
    parentId,
    role: "user",
    content,
    attachments,
    pinned: false,
    createdAt: now,
  };
  const replyParentId = isContinue ? parentId : row.id;

  const prepared = await prepareAssistantRequest(
    request,
    userId,
    session,
    isContinue ? existingMessages : [...existingMessages, row],
    replyParentId,
  );
  if (!("error" in prepared)) {
    const blocked = await reserveGeneration(userId, prepared);
    if (blocked) return blocked;
  }

  let updatedSession: ChatSessionRow = session;
  if (!isContinue) {
    try {
      await db.insert(chatMessages).values(row);
      const [withUser] = await db
        .update(chatSessions)
        .set({ archivedAt: null, updatedAt: now, activeLeafId: row.id })
        .where(eq(chatSessions.id, session.id))
        .returning();
      if (!withUser) {
        return json({ error: "Could not update the session. Try again." }, 500);
      }
      updatedSession = withUser;
    } catch {
      return json({ error: "Could not save the message. Try again." }, 500);
    }
  }

  const [bot] = await db
    .select()
    .from(bots)
    .where(eq(bots.id, session.botId))
    .limit(1);

  if (new URL(request.url).searchParams.get("stream") === "1") {
    return streamAssistantReply(
      request,
      userId,
      session,
      updatedSession,
      bot ?? null,
      isContinue ? null : row,
      replyParentId,
      prepared,
    );
  }

  let generationError: string | undefined;
  const generated =
    "error" in prepared
      ? { error: prepared.error }
      : await generateAssistantReplyFromPrepared(
          userId,
          session,
          replyParentId,
          prepared,
        );
  if ("row" in generated) {
    try {
      await db.insert(chatMessages).values(generated.row);
      const [withReply] = await db
        .update(chatSessions)
        .set({
          archivedAt: null,
          updatedAt: generated.row.createdAt,
          activeLeafId: generated.row.id,
        })
        .where(eq(chatSessions.id, session.id))
        .returning();
      if (withReply) updatedSession = withReply;
    } catch {
      generationError = "Could not save the character's reply. Try again.";
    }
  } else {
    generationError = generated.error;
  }

  const ink = await getInkStateForUser(userId).catch(() => null);
  return json(
    {
      ...(isContinue ? {} : { message: toMessage(row) }),
      session: await sessionDetail(updatedSession, bot ?? null),
      ...(generationError ? { generationError } : {}),
      ...(ink ? { ink } : {}),
    },
    201,
  );
}

async function ownedSession(
  id: string,
  userId: string,
): Promise<{ session: ChatSessionRow; bot: BotRow | null } | null> {
  const [row] = await db
    .select({ session: chatSessions, bot: bots })
    .from(chatSessions)
    .leftJoin(bots, eq(chatSessions.botId, bots.id))
    .where(eq(chatSessions.id, id))
    .limit(1);
  if (!row || row.session.userId !== userId) return null;
  return row;
}

const editMessageSchema = z.object({
  content: z.string().trim().min(1).max(8000),
});

const pinMessageSchema = z.object({
  pinned: z.boolean(),
});

/** `PUT /api/sessions/:id/messages/:messageId/pin` — pin or unpin a message. */
export async function setMessagePinned(
  request: Request,
  id: string,
  messageId: string,
): Promise<Response> {
  const userId = await currentUserId(request);
  if (!userId) return json({ error: "Sign in to pin this message." }, 401);

  const owned = await ownedSession(id, userId);
  if (!owned) return json({ error: "Session not found." }, 404);

  const parsed = pinMessageSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return json({ error: "Specify whether the message is pinned." }, 400);
  }
  const pinned = parsed.data.pinned;

  const rows = await messagesFor(owned.session.id);
  const target = rows.find((message) => message.id === messageId);
  if (!target) return json({ error: "Message not found." }, 404);

  if (Boolean(target.pinned) === pinned) {
    return json({ session: await sessionDetail(owned.session, owned.bot) });
  }

  if (pinned) {
    const inkState = await getInkStateForUser(userId);
    if (!inkState) return json({ error: "Account not found." }, 404);
    const tier = getInkTierConfig(inkState.tier);
    const limit = tier.maxPinnedMessages;
    if (limit !== null) {
      const pinnedCount = rows.filter(
        (message) => message.pinned && message.id !== target.id,
      ).length;
      if (pinnedCount >= limit) {
        return json(
          {
            error: `Your ${tier.name} plan allows up to ${limit} pinned memories. Upgrade to pin more.`,
            code: "pin_limit_reached",
            limit,
          },
          403,
        );
      }
    }
  }

  await db
    .update(chatMessages)
    .set({ pinned })
    .where(eq(chatMessages.id, target.id));
  const [updated] = await db
    .update(chatSessions)
    .set({ updatedAt: new Date() })
    .where(eq(chatSessions.id, owned.session.id))
    .returning();

  return json({
    session: await sessionDetail(updated ?? owned.session, owned.bot),
  });
}

/** `PATCH /api/sessions/:id/messages/:messageId` — rewrite a message's text. */
export async function editMessage(
  request: Request,
  id: string,
  messageId: string,
): Promise<Response> {
  const userId = await currentUserId(request);
  if (!userId) return json({ error: "Sign in to edit this message." }, 401);

  const owned = await ownedSession(id, userId);
  if (!owned) return json({ error: "Session not found." }, 404);

  const parsed = editMessageSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return json(
      { error: parsed.error.issues[0]?.message ?? "Message cannot be empty." },
      400,
    );
  }

  const [target] = await db
    .select()
    .from(chatMessages)
    .where(
      and(eq(chatMessages.id, messageId), eq(chatMessages.sessionId, owned.session.id)),
    )
    .limit(1);
  if (!target) return json({ error: "Message not found." }, 404);

  const now = new Date();
  await db
    .update(chatMessages)
    .set({ content: parsed.data.content })
    .where(eq(chatMessages.id, target.id));
  const [updated] = await db
    .update(chatSessions)
    .set({ updatedAt: now })
    .where(eq(chatSessions.id, owned.session.id))
    .returning();

  return json({
    session: await sessionDetail(updated ?? owned.session, owned.bot),
  });
}

/** `DELETE /api/sessions/:id/messages/:messageId` — drop a message and its replies. */
export async function deleteMessage(
  request: Request,
  id: string,
  messageId: string,
): Promise<Response> {
  const userId = await currentUserId(request);
  if (!userId) return json({ error: "Sign in to delete this message." }, 401);

  const owned = await ownedSession(id, userId);
  if (!owned) return json({ error: "Session not found." }, 404);

  const rows = await messagesFor(owned.session.id);
  const target = rows.find((message) => message.id === messageId);
  if (!target) return json({ error: "Message not found." }, 404);

  const removed = new Set<string>([target.id]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const message of rows) {
      if (message.parentId && removed.has(message.parentId) && !removed.has(message.id)) {
        removed.add(message.id);
        changed = true;
      }
    }
  }

  await db.delete(chatMessages).where(inArray(chatMessages.id, [...removed]));
  const activeLeafId =
    owned.session.activeLeafId && removed.has(owned.session.activeLeafId)
      ? (target.parentId ?? null)
      : (owned.session.activeLeafId ?? null);
  const [updated] = await db
    .update(chatSessions)
    .set({ updatedAt: new Date(), activeLeafId })
    .where(eq(chatSessions.id, owned.session.id))
    .returning();

  return json({
    session: await sessionDetail(updated ?? owned.session, owned.bot),
  });
}

/** `POST /api/sessions/:id/messages/:messageId/regenerate` — new assistant sibling. */
export async function regenerateMessage(
  request: Request,
  id: string,
  messageId: string,
): Promise<Response> {
  const userId = await currentUserId(request);
  if (!userId) return json({ error: "Sign in to regenerate a reply." }, 401);

  const owned = await ownedSession(id, userId);
  if (!owned) return json({ error: "Session not found." }, 404);

  const rows = await messagesFor(owned.session.id);
  const target = rows.find((message) => message.id === messageId);
  if (!target) return json({ error: "Message not found." }, 404);
  if (target.role !== "assistant") {
    return json({ error: "Only character replies can be regenerated." }, 400);
  }

  const inkState = await getInkStateForUser(userId);
  if (!inkState) return json({ error: "Account not found." }, 404);
  const tier = getInkTierConfig(inkState.tier);
  if (tier.maxSwipesPerReply !== null) {
    // Greeting rows share a null parent with swipe variants of a root reply;
    // exclude the other configured greetings so they don't eat the allowance.
    const greetingTexts =
      target.parentId === null
        ? greetingTextSet(owned.session, owned.bot)
        : null;
    const siblings = rows.filter(
      (message) =>
        message.parentId === target.parentId &&
        message.role === "assistant" &&
        !(
          greetingTexts &&
          message.id !== target.id &&
          greetingTexts.has(message.content.trim())
        ),
    );
    if (siblings.length >= tier.maxSwipesPerReply) {
      return json(
        {
          error: `Your ${tier.name} plan allows up to ${tier.maxSwipesPerReply} swipes per reply. Upgrade for more.`,
          code: "swipe_limit_reached",
          limit: tier.maxSwipesPerReply,
        },
        403,
      );
    }
  }

  const prepared = await prepareAssistantRequest(
    request,
    userId,
    owned.session,
    rows,
    target.parentId ?? null,
  );
  if ("error" in prepared) {
    return json({ error: prepared.error }, 502);
  }
  const blocked = await reserveGeneration(userId, prepared);
  if (blocked) return blocked;

  const generated = await generateAssistantReplyFromPrepared(
    userId,
    owned.session,
    target.parentId ?? null,
    prepared,
  );
  if ("error" in generated) {
    return json({ error: generated.error }, 502);
  }

  await db.insert(chatMessages).values(generated.row);
  const [updated] = await db
    .update(chatSessions)
    .set({
      archivedAt: null,
      updatedAt: generated.row.createdAt,
      activeLeafId: generated.row.id,
    })
    .where(eq(chatSessions.id, owned.session.id))
    .returning();

  const ink = await getInkStateForUser(userId).catch(() => null);
  return json({
    session: await sessionDetail(updated ?? owned.session, owned.bot),
    ...(ink ? { ink } : {}),
  });
}

const activeMessageSchema = z.object({
  messageId: z.string().trim().min(1).max(120),
  /** `branch` follows the newest child to its leaf; `message` stops right here. */
  target: z.enum(["branch", "message"]).optional(),
});

/**
 * `POST /api/sessions/:id/active` — switch the conversation to another branch
 * by naming any message in it. Duplicate siblings are created naturally: a new
 * message is always appended as a child of the active leaf.
 */
export async function setActiveMessage(
  request: Request,
  id: string,
): Promise<Response> {
  const userId = await currentUserId(request);
  if (!userId) return json({ error: "Sign in to view this session." }, 401);

  const [row] = await db
    .select({ session: chatSessions, bot: bots })
    .from(chatSessions)
    .leftJoin(bots, eq(chatSessions.botId, bots.id))
    .where(eq(chatSessions.id, id))
    .limit(1);
  if (!row || row.session.userId !== userId) {
    return json({ error: "Session not found." }, 404);
  }

  const parsed = activeMessageSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return json(
      { error: parsed.error.issues[0]?.message ?? "Missing message." },
      400,
    );
  }

  const rows = await messagesFor(row.session.id);
  const target = rows.find((message) => message.id === parsed.data.messageId);
  if (!target) return json({ error: "Message not found." }, 404);

  let leafId = target.id;
  if ((parsed.data.target ?? "branch") === "branch") {
    const children = new Map<string, ChatMessageRow[]>();
    for (const message of rows) {
      if (!message.parentId) continue;
      const list = children.get(message.parentId) ?? [];
      list.push(message);
      children.set(message.parentId, list);
    }
    for (const list of children.values()) list.sort(compareMessages);

    const visited = new Set<string>([leafId]);
    let current = target;
    for (;;) {
      const list = children.get(current.id);
      const next = list?.[list.length - 1];
      if (!next || visited.has(next.id)) break;
      visited.add(next.id);
      current = next;
    }
    leafId = current.id;
  }

  const [updated] = await db
    .update(chatSessions)
    .set({ activeLeafId: leafId, updatedAt: new Date() })
    .where(eq(chatSessions.id, row.session.id))
    .returning();
  if (!updated) {
    return json({ error: "Could not switch branches. Try again." }, 500);
  }

  return json({ session: await sessionDetail(updated, row.bot) });
}

/** `DELETE /api/sessions/:id` — permanently remove a session and its messages. */
export async function deleteSession(
  request: Request,
  id: string,
): Promise<Response> {
  const userId = await currentUserId(request);
  if (!userId) return json({ error: "Sign in to delete this session." }, 401);

  const [existing] = await db
    .select({ id: chatSessions.id })
    .from(chatSessions)
    .where(and(eq(chatSessions.id, id), eq(chatSessions.userId, userId)))
    .limit(1);
  if (!existing) return json({ error: "Session not found." }, 404);

  await db.delete(chatMessages).where(eq(chatMessages.sessionId, id));
  await db.delete(chatSessions).where(eq(chatSessions.id, id));
  return json({ ok: true });
}

/** `POST /api/sessions/:id/archive` — hide a session from the active list. */
export async function archiveSession(
  request: Request,
  id: string,
): Promise<Response> {
  const userId = await currentUserId(request);
  if (!userId) return json({ error: "Sign in to archive this session." }, 401);

  const [updated] = await db
    .update(chatSessions)
    .set({ archivedAt: new Date() })
    .where(and(eq(chatSessions.id, id), eq(chatSessions.userId, userId)))
    .returning({ id: chatSessions.id });

  if (!updated) return json({ error: "Session not found." }, 404);
  return json({ ok: true });
}

/**
 * `POST /api/sessions/:id/refresh` — re-capture the bot and its lorebook into
 * the session snapshot. This is the only way an existing session picks up
 * edits made to the bot or lorebook after the session started.
 */
export async function refreshSessionSnapshot(
  request: Request,
  id: string,
): Promise<Response> {
  const userId = await currentUserId(request);
  if (!userId) return json({ error: "Sign in to update this session." }, 401);

  const [session] = await db
    .select()
    .from(chatSessions)
    .where(eq(chatSessions.id, id))
    .limit(1);
  if (!session || session.userId !== userId) {
    return json({ error: "Session not found." }, 404);
  }

  const [bot] = await db
    .select()
    .from(bots)
    .where(eq(bots.id, session.botId))
    .limit(1);
  if (!bot) return json({ error: "Bot not found." }, 404);

  const now = new Date();
  const snapshots = await captureSnapshots(bot, now);
  const [updated] = await db
    .update(chatSessions)
    .set({
      botSnapshot: snapshots.botSnapshot,
      lorebookSnapshot: snapshots.lorebookSnapshot,
      lorebookSnapshots: snapshots.lorebookSnapshots,
    })
    .where(eq(chatSessions.id, session.id))
    .returning();

  if (!updated) {
    return json({ error: "Could not update the session. Try again." }, 500);
  }
  return json({ session: await sessionDetail(updated, bot) });
}

const overridesSchema = z.object({
  inChatName: z.string().max(80).optional(),
  description: z.string().max(50_000).optional(),
  scenario: z.string().max(50_000).optional(),
  customInstruction: z.string().max(50_000).optional(),
  postHistoryInstruction: z.string().max(50_000).optional(),
  behavior: behaviorSchema.partial().optional(),
});

const overridesBodySchema = z.object({
  overrides: overridesSchema.nullable(),
});

function cleanOverrides(
  value: z.infer<typeof overridesSchema> | null,
): BotDefinitionOverrides | null {
  if (!value) return null;
  const result: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (entry !== undefined) result[key] = entry;
  }
  if (Object.keys(result).length === 0) return null;
  return result as unknown as BotDefinitionOverrides;
}

/**
 * `PUT /api/sessions/:id/overrides` — replace the session's definition
 * overrides. Sending `{ overrides: null }` restores the snapshot's original
 * definitions.
 */
export async function setSessionOverrides(
  request: Request,
  id: string,
): Promise<Response> {
  const userId = await currentUserId(request);
  if (!userId) return json({ error: "Sign in to edit this session." }, 401);

  const [session] = await db
    .select()
    .from(chatSessions)
    .where(eq(chatSessions.id, id))
    .limit(1);
  if (!session || session.userId !== userId) {
    return json({ error: "Session not found." }, 404);
  }

  const parsed = overridesBodySchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return json(
      {
        error:
          parsed.error.issues[0]?.message ?? "Invalid definition overrides.",
      },
      400,
    );
  }

  const overrides = cleanOverrides(parsed.data.overrides);
  const [updated] = await db
    .update(chatSessions)
    .set({ botOverrides: overrides })
    .where(eq(chatSessions.id, session.id))
    .returning();
  if (!updated) {
    return json({ error: "Could not save the changes. Try again." }, 500);
  }

  const [bot] = await db
    .select()
    .from(bots)
    .where(eq(bots.id, updated.botId))
    .limit(1);
  return json({ session: await sessionDetail(updated, bot ?? null) });
}

const sessionSettingsSchema = z.object({
  title: z.string().trim().max(120).optional(),
  personaId: z.string().trim().max(80).nullable().optional(),
  language: z.string().trim().max(64).optional(),
  theme: z
    .enum(["latte", "frappe", "macchiato", "mocha"])
    .nullable()
    .optional(),
  autoSummary: z.boolean().optional(),
  translatorId: z.string().trim().max(120).nullable().optional(),
});

const sessionMemorySchema = z.object({
  summary: z.string().trim().min(1).max(20_000),
  messageCount: z.number().int().nonnegative(),
  /** Optional explicit pruning boundary; omitted keeps the existing one. */
  prunedThroughId: z.string().trim().max(120).nullable().optional(),
});

const sessionPatchSchema = z.object({
  memory: sessionMemorySchema.nullable().optional(),
  settings: sessionSettingsSchema.optional(),
});

/** Apply a partial settings patch on top of the session's current settings. */
function mergeSettings(
  existing: SessionSettings | null | undefined,
  value: z.infer<typeof sessionSettingsSchema>,
): SessionSettings {
  const result: SessionSettings = { ...(existing ?? {}) };
  if (value.title !== undefined) {
    const title = value.title.trim();
    if (title) result.title = title;
    else delete result.title;
  }
  if (value.language !== undefined) {
    const language = value.language.trim();
    if (language) result.language = language;
    else delete result.language;
  }
  if (value.personaId !== undefined) {
    // Null clears the persona; a string selects one.
    if (value.personaId) result.personaId = value.personaId;
    else delete result.personaId;
  }
  if (value.theme !== undefined) {
    // Null clears the override and falls back to the account theme.
    if (value.theme) result.theme = value.theme;
    else delete result.theme;
  }
  if (value.autoSummary !== undefined) {
    // Absence means enabled, so only the opt-out is stored.
    if (value.autoSummary) delete result.autoSummary;
    else result.autoSummary = false;
  }
  if (value.translatorId !== undefined) {
    // Null clears the translator; a string selects one.
    if (value.translatorId) result.translatorId = value.translatorId;
    else delete result.translatorId;
  }
  return result;
}

/**
 * Swap a session's root greeting branches to another language's greetings.
 * Branches that already started a conversation are kept; untouched greetings
 * for other languages are removed. Returns the leaf to activate.
 */
async function applyGreetingLanguage(
  sessionId: string,
  picked: PickedGreetings,
  at: Date,
): Promise<string | null> {
  const messages = await messagesFor(sessionId);
  const roots = messages.filter(
    (message) => message.parentId === null && message.role === "assistant",
  );
  const hasChildren = new Set(
    messages
      .map((message) => message.parentId)
      .filter((id): id is string => Boolean(id)),
  );
  const rootByText = new Map<string, ChatMessageRow>();
  for (const root of roots) {
    const text = root.content.trim();
    if (!rootByText.has(text)) rootByText.set(text, root);
  }
  const targetTexts = new Set(picked.texts);
  const staleRootIds = roots
    .filter(
      (root) =>
        !targetTexts.has(root.content.trim()) && !hasChildren.has(root.id),
    )
    .map((root) => root.id);
  const missing = picked.texts.filter((text) => !rootByText.has(text));
  const latest =
    messages.length > 0
      ? [...messages].sort(compareMessages).at(-1)!.createdAt.getTime()
      : at.getTime();
  const newRows: ChatMessageRow[] = missing.map((text, index) => ({
    id: crypto.randomUUID(),
    sessionId,
    parentId: null,
    role: "assistant",
    content: text,
    attachments: null,
    pinned: false,
    createdAt: new Date(latest + index + 1),
  }));

  if (staleRootIds.length > 0) {
    await db
      .delete(chatMessages)
      .where(inArray(chatMessages.id, staleRootIds));
  }
  if (newRows.length > 0) {
    await db.insert(chatMessages).values(newRows);
  }

  const rootIdFor = (text: string | undefined) => {
    if (!text) return undefined;
    const existing = rootByText.get(text);
    if (existing) return existing.id;
    const index = missing.indexOf(text);
    return index >= 0 ? newRows[index]?.id : undefined;
  };
  return rootIdFor(picked.defaultText) ?? rootIdFor(picked.texts[0]) ?? null;
}

/**
 * `PATCH /api/sessions/:id` — update the session's memory summary or settings.
 * Only the fields present in the body are replaced.
 */
export async function updateSession(
  request: Request,
  id: string,
): Promise<Response> {
  const userId = await currentUserId(request);
  if (!userId) return json({ error: "Sign in to edit this session." }, 401);

  const [row] = await db
    .select({ session: chatSessions, bot: bots })
    .from(chatSessions)
    .leftJoin(bots, eq(chatSessions.botId, bots.id))
    .where(eq(chatSessions.id, id))
    .limit(1);
  if (!row || row.session.userId !== userId) {
    return json({ error: "Session not found." }, 404);
  }

  const parsed = sessionPatchSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return json(
      { error: parsed.error.issues[0]?.message ?? "Invalid session update." },
      400,
    );
  }

  const patch: Partial<typeof chatSessions.$inferInsert> = {};
  if (parsed.data.memory !== undefined) {
    const existing = normalizeMemory(row.session.memory);
    const prunedThroughId =
      parsed.data.memory?.prunedThroughId !== undefined
        ? parsed.data.memory.prunedThroughId
        : (existing?.prunedThroughId ?? null);
    patch.memory = parsed.data.memory
      ? {
          ...parsed.data.memory,
          ...(prunedThroughId ? { prunedThroughId } : {}),
          updatedAt: Date.now(),
        }
      : null;
  }
  if (parsed.data.settings !== undefined) {
    const nextSettings = mergeSettings(
      row.session.settings,
      parsed.data.settings,
    );
    patch.settings = Object.keys(nextSettings).length > 0 ? nextSettings : null;
    const requestedLanguage = nextSettings.language;
    if (
      requestedLanguage &&
      requestedLanguage !== row.session.settings?.language
    ) {
      const source = row.session.botSnapshot ?? row.bot;
      if (source) {
        const picked = pickGreetings(
          source.greetings ?? {},
          source.languages ?? [],
          requestedLanguage,
        );
        if (picked.language === requestedLanguage && picked.texts.length > 0) {
          patch.activeLeafId = await applyGreetingLanguage(
            row.session.id,
            picked,
            new Date(),
          );
        }
      }
    }
  }

  if (Object.keys(patch).length === 0) {
    return json({ session: await sessionDetail(row.session, row.bot) });
  }

  patch.updatedAt = new Date();
  const [updated] = await db
    .update(chatSessions)
    .set(patch)
    .where(eq(chatSessions.id, row.session.id))
    .returning();
  if (!updated) {
    return json({ error: "Could not save the changes. Try again." }, 500);
  }
  return json({ session: await sessionDetail(updated, row.bot) });
}

/**
 * Trailing summarization instruction (automatic pruning and manual generation).
 * It rides at the END of the replayed conversation request (never as a separate
 * system prompt) so the summarization call is a prefix-extension of the warm
 * conversation request and reuses DeepSeek's prefix cache instead of paying
 * full price for the replay.
 */
const SUMMARY_INSTRUCTION =
  "You are now acting as a compaction engine. Condense the conversation ABOVE into a concise long-term memory summary for this ongoing roleplay chat. " +
  "If a previous chat summary appears above, merge its still-relevant details into the new summary. " +
  "Capture important events, relationships, character details, promises, and the current situation. " +
  "Write in the same language as the conversation, in plain prose with no preamble, no Markdown, and no bullet list. " +
  "Do not mention this summarization request. Return only the summary, under 180 words.";

export const DEEPSEEK_MODEL = "deepseek-flash";

export type ChatCompletionRole = "system" | "user" | "assistant";

export interface ChatCompletionMessage {
  role: ChatCompletionRole;
  content: string;
}

/** Send a chat completion request to the reader's configured provider. */
export async function requestChatCompletion(
  provider: "deepseek" | "openrouter",
  apiKey: string,
  messages: ChatCompletionMessage[],
  options: {
    temperature?: number;
    maxTokens?: number;
    signal?: AbortSignal;
    userId?: string;
    tier?: InkTierId;
  } = {},
): Promise<{ text: string; usage?: unknown } | { error: string }> {
  const endpoint =
    provider === "deepseek"
      ? "https://api.deepseek.com/chat/completions"
      : "https://openrouter.ai/api/v1/chat/completions";
  const model = provider === "deepseek" ? DEEPSEEK_MODEL : "openrouter/auto";
  const headers: Record<string, string> = {
    "content-type": "application/json",
    authorization: `Bearer ${apiKey}`,
  };
  if (provider === "openrouter") {
    headers["HTTP-Referer"] = "https://charia.app";
    headers["X-Title"] = "Charia";
  }

  let release: (() => void) | null = null;
  if (provider === "deepseek") {
    const tier: InkTierId =
      options.tier ??
      (options.userId
        ? ((await getInkStateForUser(options.userId).catch(() => null))?.tier ??
          "free")
        : "free");
    try {
      release = await acquireDeepSeekSlot(tier, options.signal);
    } catch {
      return { error: "The AI provider is busy. Please try again." };
    }
  }

  try {
    let response: Response;
    try {
      response = await fetch(endpoint, {
        method: "POST",
        headers,
        signal: options.signal,
        body: JSON.stringify({
          model,
          ...(provider === "deepseek"
            ? {
                thinking: { type: "disabled" },
                ...(options.userId
                  ? { user_id: deepseekUserId(options.userId) }
                  : {}),
              }
            : {}),
          temperature: options.temperature ?? 0.9,
          max_tokens: options.maxTokens ?? 1024,
          messages,
        }),
      });
    } catch {
      return {
        error:
          "Could not reach the AI provider. Check your connection and try again.",
      };
    }

    const data = (await response.json().catch(() => null)) as {
      choices?: { message?: { content?: unknown } }[];
      usage?: unknown;
      error?: { message?: unknown } | string;
      message?: unknown;
    } | null;

    if (!response.ok) {
      const rawError = data?.error;
      const providerMessage =
        typeof rawError === "string"
          ? rawError
          : rawError &&
              typeof rawError === "object" &&
              typeof (rawError as { message?: unknown }).message === "string"
            ? (rawError as { message: string }).message
            : typeof data?.message === "string"
              ? data.message
              : "";
      return {
        error:
          providerMessage ||
          `The provider rejected the request (${response.status}).`,
      };
    }

    const content = data?.choices?.[0]?.message?.content;
    let text = "";
    if (typeof content === "string") {
      text = content;
    } else if (Array.isArray(content)) {
      text = content
        .map((part) =>
          part &&
          typeof part === "object" &&
          typeof (part as { text?: unknown }).text === "string"
            ? (part as { text: string }).text
            : "",
        )
        .join("");
    }
    text = text.trim();
    if (!text) return { error: "The provider returned an empty reply." };
    return { text, usage: data?.usage };
  } finally {
    release?.();
  }
}

function extractDeltaText(delta: unknown): string {
  if (typeof delta === "string") return delta;
  if (Array.isArray(delta)) {
    return delta
      .map((part) =>
        part &&
        typeof part === "object" &&
        typeof (part as { text?: unknown }).text === "string"
          ? (part as { text: string }).text
          : "",
      )
      .join("");
  }
  return "";
}

/** Stream an OpenAI-compatible chat completion, invoking `onDelta` per chunk. */
export async function requestChatCompletionStream(
  provider: "deepseek" | "openrouter",
  apiKey: string,
  messages: ChatCompletionMessage[],
  options: {
    temperature?: number;
    maxTokens?: number;
    signal?: AbortSignal;
    onDelta?: (text: string) => void;
    userId?: string;
    tier?: InkTierId;
  } = {},
): Promise<{
  text: string;
  usage?: unknown;
  error?: string;
  aborted?: boolean;
}> {
  const endpoint =
    provider === "deepseek"
      ? "https://api.deepseek.com/chat/completions"
      : "https://openrouter.ai/api/v1/chat/completions";
  const model = provider === "deepseek" ? DEEPSEEK_MODEL : "openrouter/auto";
  const headers: Record<string, string> = {
    "content-type": "application/json",
    authorization: `Bearer ${apiKey}`,
  };
  if (provider === "openrouter") {
    headers["HTTP-Referer"] = "https://charia.app";
    headers["X-Title"] = "Charia";
  }

  let release: (() => void) | null = null;
  if (provider === "deepseek") {
    const tier: InkTierId =
      options.tier ??
      (options.userId
        ? ((await getInkStateForUser(options.userId).catch(() => null))?.tier ??
          "free")
        : "free");
    try {
      release = await acquireDeepSeekSlot(tier, options.signal);
    } catch {
      if (options.signal?.aborted) return { text: "", aborted: true };
      return {
        text: "",
        error: "The AI provider is busy. Please try again.",
      };
    }
  }

  try {
  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers,
      signal: options.signal,
      body: JSON.stringify({
        model,
        ...(provider === "deepseek"
          ? {
              thinking: { type: "disabled" },
              ...(options.userId
                ? { user_id: deepseekUserId(options.userId) }
                : {}),
            }
          : {}),
        temperature: options.temperature ?? 0.9,
        max_tokens: options.maxTokens ?? 1024,
        messages,
        stream: true,
        stream_options: { include_usage: true },
      }),
    });
  } catch {
    if (options.signal?.aborted) return { text: "", aborted: true };
    return {
      text: "",
      error:
        "Could not reach the AI provider. Check your connection and try again.",
    };
  }

  if (!response.ok) {
    const data = (await response.json().catch(() => null)) as {
      error?: { message?: unknown } | string;
      message?: unknown;
    } | null;
    const rawError = data?.error;
    const providerMessage =
      typeof rawError === "string"
        ? rawError
        : rawError &&
            typeof rawError === "object" &&
            typeof (rawError as { message?: unknown }).message === "string"
          ? (rawError as { message: string }).message
          : typeof data?.message === "string"
            ? data.message
            : "";
    return {
      text: "",
      error:
        providerMessage ||
        `The provider rejected the request (${response.status}).`,
    };
  }
  if (!response.body) {
    return { text: "", error: "The provider returned an empty stream." };
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let text = "";
  let streamError: string | undefined;
  let usage: unknown;

  const consumeLine = (rawLine: string) => {
    const line = rawLine.trim();
    // DeepSeek/SSE keep-alive comments start with ':' and are not JSON data.
    if (line.startsWith(":")) return;
    if (!line.startsWith("data:")) return;
    const payload = line.slice(5).trim();
    if (!payload || payload === "[DONE]") return;
    try {
      const parsed = JSON.parse(payload) as {
        choices?: { delta?: { content?: unknown } }[];
        usage?: unknown;
        error?: { message?: unknown } | string;
      };
      if (parsed.usage) usage = parsed.usage;
      if (parsed.error) {
        streamError =
          typeof parsed.error === "string"
            ? parsed.error
            : typeof parsed.error.message === "string"
              ? parsed.error.message
              : "The provider returned an error.";
        return;
      }
      const chunk = extractDeltaText(parsed.choices?.[0]?.delta?.content);
      if (chunk) {
        text += chunk;
        options.onDelta?.(chunk);
      }
    } catch {
      // Ignore malformed keepalive/partial lines from the provider.
    }
  };

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let newline = buffer.indexOf("\n");
      while (newline >= 0) {
        consumeLine(buffer.slice(0, newline));
        buffer = buffer.slice(newline + 1);
        newline = buffer.indexOf("\n");
      }
      if (streamError) break;
    }
    buffer += decoder.decode();
    if (buffer.trim()) consumeLine(buffer);
  } catch {
    await reader.cancel().catch(() => undefined);
    if (options.signal?.aborted) {
      return { text: text.trim(), usage, aborted: true };
    }
    return {
      text: text.trim(),
      usage,
      error: "The provider stream was interrupted.",
    };
  }

  const trimmed = text.trim();
  if (options.signal?.aborted) {
    return { text: trimmed, usage, aborted: true };
  }
  if (streamError) return { text: trimmed, usage, error: streamError };
  if (!trimmed) return { text: "", usage, error: "The provider returned an empty reply." };
  return { text: trimmed, usage };
  } finally {
    release?.();
  }
}


type Provider = {
  provider: "deepseek" | "openrouter";
  key: string;
  /** True when the key came from the device via BYOK headers. */
  byok: boolean;
  /** BYOK-only overrides (unlocked context/reply limits). */
  maxContext?: number;
  maxTokens?: number;
};

/**
 * BYOK request headers win when present (paid by the user's own key, no Ink).
 * Otherwise fall back to the platform server env keys, DeepSeek first.
 */
async function providerForRequest(
  request: Request,
  userId: string,
): Promise<Provider | null> {
  const byok = readByokRequest(request);
  if (byok) {
    return {
      provider: byok.provider,
      key: byok.key,
      byok: true,
      maxContext: byok.maxContext,
      maxTokens: byok.maxTokens,
    };
  }
  const deepseekKey = await getUserProviderKey(userId, "deepseek");
  if (deepseekKey) {
    return { provider: "deepseek", key: deepseekKey, byok: false };
  }
  const openrouterKey = await getUserProviderKey(userId, "openrouter");
  return openrouterKey
    ? { provider: "openrouter", key: openrouterKey, byok: false }
    : null;
}

interface PreparedAssistantRequest {
  provider: Provider;
  messages: ChatCompletionMessage[];
  promptTokens: number;
  maxTokens: number;
  tier: InkTierConfig;
}

interface SawtoothPromptResult {
  messages: ChatCompletionMessage[];
  promptTokens: number;
  maxTokens: number;
  tier: InkTierConfig;
}

interface PromptPersonaData {
  name: string;
  /** Name used in chat; `{{user}}` reads this before `name`. */
  inChatName: string;
  description: string;
  behavior: ReturnType<typeof normalizeBehavior>;
  customInstruction: string;
}

/** Persona fields bot replies use; behavior/custom instructions are for impersonation only. */
interface BotPromptPersona {
  name: string;
  /** Name used in chat; `{{user}}` reads this before `name`. */
  inChatName: string;
  description: string;
}

const PROMPT_MESSAGE_OVERHEAD_TOKENS = 4;

async function countPromptMessagesTokens(
  messages: PromptMessage[],
): Promise<number> {
  let total = 0;
  for (const message of messages) {
    total += (await countTokens(message.content)) + PROMPT_MESSAGE_OVERHEAD_TOKENS;
  }
  return total;
}

/**
 * Summarize the pruned head of a conversation by replaying the exact cached
 * prefix: static sections, existing rolling summary, `[Start a new Chat]`, and
 * the dropped turns as real user/assistant messages. The compaction directive
 * is appended as a trailing user message. A summarizer system prompt at token 0
 * would differ from the warm request and cause a 100% cache miss.
 */
async function summarizePrunedMessages(
  userId: string,
  provider: Provider,
  prefixMessages: ChatCompletionMessage[],
): Promise<string | null> {
  const messages: ChatCompletionMessage[] = [
    ...prefixMessages,
    { role: "user", content: SUMMARY_INSTRUCTION },
  ];
  const result = await requestChatCompletion(
    provider.provider,
    provider.key,
    messages,
    { temperature: 0.4, maxTokens: 1024, userId },
  );
  if ("error" in result) return null;
  if (!provider.byok) {
    const promptTokens = await countPromptMessagesTokens(messages);
    const completionTokens = await countTokens(result.text);
    await chargeInkFromRawUsage(userId, result.usage, {
      promptTokens,
      completionTokens,
    });
  }
  return result.text.trim();
}

/**
 * Build the sawtooth context for one request: cached static prefix, rolling
 * summary, and append-only history trimmed only when the tier's context ceiling
 * is crossed. Pruned turns are folded into the summary and the cache-friendly
 * prefix is rebuilt once, then appended again turn by turn.
 */
async function buildSawtoothPrompt(
  userId: string,
  provider: Provider,
  session: ChatSessionRow,
  path: ChatMessageRow[],
  persona: BotPromptPersona | null,
  accountName: string,
  personaLorebooks: LorebookSnapshot[],
  pinnedMessages: ChatMessageRow[] = [],
): Promise<SawtoothPromptResult | { error: string }> {
  const inkState = await getInkStateForUser(userId);
  if (!inkState) return { error: "Account not found." };
  const planTier = getInkTierConfig(inkState.tier);
  const autoSummaryEnabled = session.settings?.autoSummary !== false;
  // BYOK unlocks context/reply size and automatic summaries; the session's
  // memory toggle can opt out for any plan. Subscription perks (swipes,
  // branches, personas, pins) remain enforced from the plan tier elsewhere.
  const tier: InkTierConfig = provider.byok
    ? {
        ...planTier,
        maxContext: provider.maxContext ?? planTier.maxContext,
        maxTokens: provider.maxTokens ?? planTier.maxTokens,
        skipSummary: !autoSummaryEnabled,
      }
    : {
        ...planTier,
        skipSummary: planTier.skipSummary || !autoSummaryEnabled,
      };
  let memory = normalizeMemory(session.memory);

  let basePath = path;
  const boundaryId = memory?.prunedThroughId;
  if (boundaryId) {
    const boundaryIndex = path.findIndex((message) => message.id === boundaryId);
    if (boundaryIndex >= 0) basePath = path.slice(boundaryIndex + 1);
  }

  const partsFor = (historyPath: ChatMessageRow[], summary: string | null) =>
    buildSessionPromptParts({
      session,
      path: historyPath,
      persona,
      accountName,
      memorySummary: summary,
      personaLorebooks,
      pinnedMessages,
    });

  let parts = await partsFor(basePath, memory?.summary ?? null);
  let staticTokens = await countPromptMessagesTokens(parts.staticMessages);
  let summaryTokens = parts.summaryMessage
    ? (await countTokens(parts.summaryMessage.content)) +
      PROMPT_MESSAGE_OVERHEAD_TOKENS
    : 0;
  const worldInfoTokens = parts.worldInfoMessage
    ? (await countTokens(parts.worldInfoMessage.content)) +
      PROMPT_MESSAGE_OVERHEAD_TOKENS
    : 0;
  let historyMessages = parts.historyMessages;
  let markerTokens = 0;
  let markerMessage: PromptMessage | null = null;
  if (
    historyMessages[0]?.role === "system" &&
    historyMessages[0].content === "[Start a new Chat]"
  ) {
    markerMessage = historyMessages[0] ?? null;
    markerTokens =
      (await countTokens(historyMessages[0].content)) +
      PROMPT_MESSAGE_OVERHEAD_TOKENS;
    historyMessages = historyMessages.slice(1);
  }
  const historyTokens = await Promise.all(
    historyMessages.map(
      async (message) =>
        (await countTokens(message.content)) + PROMPT_MESSAGE_OVERHEAD_TOKENS,
    ),
  );
  const totalTokens =
    staticTokens +
    markerTokens +
    summaryTokens +
    worldInfoTokens +
    historyTokens.reduce((sum, value) => sum + value, 0);

  if (totalTokens > tier.maxContext && historyMessages.length > 1) {
    const pruneTarget = Math.min(
      SAWTOOTH_PRUNE_TARGET_TOKENS,
      Math.max(1000, Math.floor(tier.maxContext * 0.75)),
    );
    let dropCount = 0;
    let remaining = totalTokens;
    while (
      remaining > pruneTarget &&
      dropCount < historyMessages.length - 1
    ) {
      remaining -= historyTokens[dropCount] ?? 0;
      dropCount += 1;
    }
    if (dropCount > 0) {
      const dropped = basePath.slice(0, dropCount);
      const keptPath = basePath.slice(dropCount);
      const previous = memory?.summary ?? "";
      // Replay the exact cached prefix up to the prune boundary: the static
      // prefix, the existing summary, the chat-start marker, and the dropped
      // turns as real messages. World info is tail-injected, so it never sits
      // inside this leading slice.
      const summaryPrefix: ChatCompletionMessage[] = [
        ...parts.staticMessages,
        ...(parts.summaryMessage ? [parts.summaryMessage] : []),
        ...(markerMessage ? [markerMessage] : []),
        ...historyMessages.slice(0, dropCount),
      ];
      const summaryText = tier.skipSummary
        ? previous.trim()
        : (await summarizePrunedMessages(
            userId,
            provider,
            summaryPrefix,
          ) ?? previous
          ).trim();
      const lastDropped = dropped.at(-1);
      const coveredIndex = lastDropped
        ? path.findIndex((message) => message.id === lastDropped.id)
        : -1;
      const nextPrunedThroughId = lastDropped?.id ?? boundaryId ?? null;
      if (summaryText || nextPrunedThroughId) {
        memory = {
          summary: summaryText,
          messageCount: coveredIndex >= 0 ? coveredIndex + 1 : path.length,
          ...(nextPrunedThroughId
            ? { prunedThroughId: nextPrunedThroughId }
            : {}),
          updatedAt: Date.now(),
        };
        await db
          .update(chatSessions)
          .set({ memory })
          .where(eq(chatSessions.id, session.id));
      }
      parts = await partsFor(keptPath, memory?.summary ?? null);
      staticTokens = await countPromptMessagesTokens(parts.staticMessages);
      summaryTokens = parts.summaryMessage
        ? (await countTokens(parts.summaryMessage.content)) +
          PROMPT_MESSAGE_OVERHEAD_TOKENS
        : 0;
    }
  }

  const messages: ChatCompletionMessage[] = assembleSessionPromptMessages(parts);
  const promptTokens = await countPromptMessagesTokens(messages);
  return { messages, promptTokens, maxTokens: tier.maxTokens, tier };
}

/** Build the provider request shared by non-streaming and streaming replies. */
async function prepareAssistantRequest(
  request: Request,
  userId: string,
  session: ChatSessionRow,
  rows: ChatMessageRow[],
  parentId: string | null,
): Promise<PreparedAssistantRequest | { error: string }> {
  const provider = await providerForRequest(request, userId);
  if (!provider) {
    return {
      error: "AI providers are not configured. Add a BYOK key in Settings or try again later.",
    };
  }
  const path = parentId ? activePath(rows, parentId) : [];

  let persona: BotPromptPersona | null = null;
  let personaLorebooks: LorebookSnapshot[] = [];
  const personaId = session.settings?.personaId;
  if (personaId) {
    const [row] = await db
      .select()
      .from(personas)
      .where(eq(personas.id, personaId))
      .limit(1);
    if (row && row.userId === userId) {
      // Behavior/custom instructions only shape impersonation, not bot replies.
      persona = {
        name: row.name,
        inChatName: row.inChatName ?? "",
        description: row.description ?? "",
      };
      personaLorebooks = await personaLinkedLorebooks(row.lorebookIds);
    }
  }

  const [account] = await db
    .select({ name: user.name, username: user.username })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  const accountName = (account?.name || account?.username || "User").trim();

  const built = await buildSawtoothPrompt(
    userId,
    provider,
    session,
    path,
    persona,
    accountName,
    personaLorebooks,
    rows.filter((message) => message.pinned),
  );
  if ("error" in built) return built;
  return { provider, ...built };
}

/** Gate a generation request on Ink balance and the 2/min anti-spam limit. */
async function reserveGeneration(
  userId: string,
  prepared: PreparedAssistantRequest,
): Promise<Response | null> {
  const banned = await bannedGate(userId);
  if (banned) return banned;
  // BYOK requests are billed to the user's own provider key: no Ink gate.
  if (!prepared.provider.byok) {
    const required = calculateInkCost({
      prompt_cache_hit_tokens: 0,
      prompt_cache_miss_tokens: Math.max(0, Math.round(prepared.promptTokens)),
      completion_tokens: Math.max(0, Math.round(prepared.maxTokens)),
    });
    const gate = await requireInk(userId, required);
    if (!gate.ok) return gate.response;
  }
  const rate = consumeGenerationRateLimit(userId);
  if (!rate.ok) return rateLimitResponse(rate.retryAfterSeconds);
  return null;
}

/** Charge the provider's actual usage (with an abort/provider fallback). */
async function chargeCompletion(
  userId: string,
  result: { text: string; usage?: unknown; aborted?: boolean; error?: string },
  prepared: PreparedAssistantRequest,
): Promise<void> {
  if (prepared.provider.byok) return;
  const abortedMidStream = Boolean(result.aborted && !result.error);
  if (!result.usage && !result.text.trim() && !abortedMidStream) return;
  const completionTokens = result.usage
    ? 0
    : await countTokens(result.text.trim());
  await chargeInkFromRawUsage(userId, result.usage, {
    promptTokens: prepared.promptTokens,
    completionTokens,
  });
}

/** Ask the provider for an assistant message to append under `parentId`. */
async function generateAssistantReplyFromPrepared(
  userId: string,
  session: ChatSessionRow,
  parentId: string | null,
  prepared: PreparedAssistantRequest,
): Promise<{ row: ChatMessageRow } | { error: string }> {
  const result = await requestChatCompletion(
    prepared.provider.provider,
    prepared.provider.key,
    prepared.messages,
    {
      temperature: 0.9,
      maxTokens: prepared.maxTokens,
      userId,
      tier: prepared.tier.id,
    },
  );
  if ("error" in result) return { error: result.error };
  await chargeCompletion(userId, result, prepared);
  return {
    row: {
      id: crypto.randomUUID(),
      sessionId: session.id,
      parentId,
      role: "assistant",
      content: result.text,
      attachments: null,
      pinned: false,
      createdAt: new Date(),
    },
  };
}

const impersonateSchema = z.object({
  /** Text in the composer used as direction for the generated message. */
  guide: z.string().trim().max(4000).optional(),
});

/** `POST /api/sessions/:id/impersonate` — suggest a user message as the persona. */
export async function impersonateSession(
  request: Request,
  id: string,
): Promise<Response> {
  const userId = await currentUserId(request);
  if (!userId) return json({ error: "Sign in to write a message." }, 401);

  const parsed = impersonateSchema.safeParse((await readJson(request)) ?? {});
  if (!parsed.success) {
    return json(
      {
        error:
          parsed.error.issues[0]?.message ?? "Invalid impersonation request.",
        issues: parsed.error.issues,
      },
      400,
    );
  }

  const owned = await ownedSession(id, userId);
  if (!owned) return json({ error: "Session not found." }, 404);

  const provider = await providerForRequest(request, userId);
  if (!provider) {
    return json(
      {
        error:
          "AI providers are not configured. Add a BYOK key in Settings or try again later.",
      },
      400,
    );
  }

  const rows = await messagesFor(owned.session.id);
  const leafId = resolveActiveLeafId(rows, owned.session.activeLeafId ?? null);
  const path = activePath(rows, leafId);

  let persona: PromptPersonaData | null = null;
  let personaLorebooks: LorebookSnapshot[] = [];
  const personaId = owned.session.settings?.personaId;
  if (personaId) {
    const [row] = await db
      .select()
      .from(personas)
      .where(eq(personas.id, personaId))
      .limit(1);
    if (row && row.userId === userId) {
      persona = {
        name: row.name,
        inChatName: row.inChatName ?? "",
        description: row.description ?? "",
        behavior: normalizeBehavior(row.behavior, DEFAULT_PERSONA_BEHAVIOR),
        customInstruction: row.customInstruction ?? "",
      };
      personaLorebooks = await personaLinkedLorebooks(row.lorebookIds);
    }
  }

  const [account] = await db
    .select({ name: user.name, username: user.username })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  const accountName = (account?.name || account?.username || "User").trim();
  const userName =
    persona?.inChatName?.trim() || persona?.name?.trim() || accountName;
  const snapshot = owned.session.botSnapshot;
  const overrides = owned.session.botOverrides ?? {};
  const speaker =
    (overrides.inChatName ?? snapshot?.inChatName ?? snapshot?.name ?? "Assistant")
      .trim() || "Assistant";

  const built = await buildSawtoothPrompt(
    userId,
    provider,
    owned.session,
    path,
    persona,
    accountName,
    personaLorebooks,
    rows.filter((message) => message.pinned),
  );
  if ("error" in built) return json({ error: built.error }, 502);
  const messages: ChatCompletionMessage[] = [...built.messages];
  const guide = parsed.data.guide?.trim();
  const direction = guide
    ? `\n\n[The writer left this draft in the message field as a guide for what the message should lean toward. Use it for direction, intent, and tone, but write the complete message yourself instead of repeating it unless it already fits naturally: ${guide}]`
    : "";
  // Persona behavior only shapes the impersonated message, not the bot's
  // replies. With no persona selected, fall back to the account's defaults.
  const defaults = await loadPersonaDefaults(userId);
  const personaDirectives = [
    ...personaBehaviorSnippets(persona?.behavior ?? defaults.behavior),
    persona?.customInstruction ?? defaults.customInstruction,
  ]
    .map((part) => part.trim())
    .filter(Boolean);
  const personaBlock =
    personaDirectives.length > 0
      ? `\n\n[When writing ${userName}'s message, follow these persona instructions:\n${personaDirectives.join("\n")}]`
      : "";
  const directionMessage = `[Write your next reply from the point of view of ${userName}, using the chat history so far as a guideline for the writing style of ${userName}. Don't write as ${speaker} or system. Don't describe actions of ${speaker}.]${personaBlock}${direction}`;
  messages.push({ role: "system", content: directionMessage });
  const prepared: PreparedAssistantRequest = {
    provider,
    messages,
    promptTokens:
      built.promptTokens +
      (await countTokens(directionMessage)) +
      PROMPT_MESSAGE_OVERHEAD_TOKENS,
    maxTokens: built.maxTokens,
    tier: built.tier,
  };
  const blocked = await reserveGeneration(userId, prepared);
  if (blocked) return blocked;

  if (new URL(request.url).searchParams.get("stream") === "1") {
    return sseResponse(request, async (send, signal) => {
      const result = await requestChatCompletionStream(
        provider.provider,
        provider.key,
        messages,
        {
          temperature: 0.9,
          maxTokens: prepared.maxTokens,
          signal,
          onDelta: (text) => send("delta", { text }),
          userId,
          tier: prepared.tier.id,
        },
      );
      await chargeCompletion(userId, result, prepared);
      if (result.aborted) return;
      if (result.error && !result.text) {
        send("error", { error: result.error });
        return;
      }
      const ink = await getInkStateForUser(userId).catch(() => null);
      send("done", {
        text: result.text.trim(),
        ...(ink ? { ink } : {}),
      });
    });
  }

  const result = await requestChatCompletion(
    provider.provider,
    provider.key,
    messages,
    {
      temperature: 0.9,
      maxTokens: prepared.maxTokens,
      userId,
      tier: prepared.tier.id,
    },
  );
  if ("error" in result) return json({ error: result.error }, 502);
  await chargeCompletion(userId, result, prepared);
  const ink = await getInkStateForUser(userId).catch(() => null);
  return json({ text: result.text, ...(ink ? { ink } : {}) });
}

/**
 * `POST /api/sessions/:id/memory/generate` — ask the reader's configured AI
 * provider to summarize the active branch for long-term memory.
 */
export async function generateSessionSummary(
  request: Request,
  id: string,
): Promise<Response> {
  const userId = await currentUserId(request);
  if (!userId) return json({ error: "Sign in to generate a summary." }, 401);
  const banned = await bannedGate(userId);
  if (banned) return banned;

  const [row] = await db
    .select({ session: chatSessions, bot: bots })
    .from(chatSessions)
    .leftJoin(bots, eq(chatSessions.botId, bots.id))
    .where(eq(chatSessions.id, id))
    .limit(1);
  if (!row || row.session.userId !== userId) {
    return json({ error: "Session not found." }, 404);
  }

  const rows = await messagesFor(row.session.id);
  const leafId = resolveActiveLeafId(rows, row.session.activeLeafId ?? null);
  const path = activePath(rows, leafId);
  if (path.length === 0) {
    return json({ error: "There is nothing to summarize yet." }, 400);
  }

  const provider = await providerForRequest(request, userId);
  if (!provider) {
    return json(
      {
        error:
          "AI providers are not configured. Add a BYOK key in Settings or try again later.",
      },
      400,
    );
  }

  const personaId = row.session.settings?.personaId;
  let persona: BotPromptPersona | null = null;
  let personaLorebooks: LorebookSnapshot[] = [];
  if (personaId) {
    const [personaRow] = await db
      .select()
      .from(personas)
      .where(eq(personas.id, personaId))
      .limit(1);
    if (personaRow && personaRow.userId === userId) {
      persona = {
        name: personaRow.name,
        inChatName: personaRow.inChatName ?? "",
        description: personaRow.description ?? "",
      };
      personaLorebooks = await personaLinkedLorebooks(personaRow.lorebookIds);
    }
  }
  const [account] = await db
    .select({ name: user.name, username: user.username })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  const accountName = (account?.name || account?.username || "User").trim();

  const memory = normalizeMemory(row.session.memory);
  let basePath = path;
  const boundaryId = memory?.prunedThroughId;
  if (boundaryId) {
    const boundaryIndex = path.findIndex((message) => message.id === boundaryId);
    if (boundaryIndex >= 0) basePath = path.slice(boundaryIndex + 1);
  }
  // Replay the exact request prefix the chat itself sends (static sections,
  // existing summary, chat-start marker, and active history) and append the
  // summarization directive as a trailing user message for prefix-cache reuse.
  const parts = await buildSessionPromptParts({
    session: row.session,
    path: basePath,
    persona,
    accountName,
    memorySummary: memory?.summary ?? null,
    personaLorebooks,
    pinnedMessages: rows.filter((message) => message.pinned),
  });
  const messages: ChatCompletionMessage[] = [
    ...assembleSessionPromptMessages(parts),
    { role: "user", content: SUMMARY_INSTRUCTION },
  ];
  const summaryPromptTokens = await countPromptMessagesTokens(messages);

  if (new URL(request.url).searchParams.get("stream") === "1") {
    return sseResponse(request, async (send, signal) => {
      const result = await requestChatCompletionStream(
        provider.provider,
        provider.key,
        messages,
        {
          temperature: 0.4,
          maxTokens: 1024,
          signal,
          onDelta: (text) => send("delta", { text }),
          userId,
        },
      );
      if (
        !provider.byok &&
        (result.usage || result.text.trim() || (result.aborted && !result.error))
      ) {
        await chargeInkFromRawUsage(userId, result.usage, {
          promptTokens: summaryPromptTokens,
          completionTokens: result.usage
            ? 0
            : await countTokens(result.text.trim()),
        });
      }
      if (result.aborted) return;
      if (result.error && !result.text) {
        send("error", { error: result.error });
        return;
      }
      const ink = await getInkStateForUser(userId).catch(() => null);
      send("done", {
        summary: result.text.trim(),
        ...(ink ? { ink } : {}),
      });
    });
  }

  const result = await requestChatCompletion(
    provider.provider,
    provider.key,
    messages,
    { temperature: 0.4, maxTokens: 1024, userId },
  );

  if ("error" in result) {
    return json({ error: result.error }, 502);
  }
  if (!provider.byok) {
    await chargeInkFromRawUsage(userId, result.usage, {
      promptTokens: summaryPromptTokens,
      completionTokens: result.usage
        ? 0
        : await countTokens(result.text.trim()),
    });
  }
  const ink = await getInkStateForUser(userId).catch(() => null);
  return json({ summary: result.text, ...(ink ? { ink } : {}) });
}
