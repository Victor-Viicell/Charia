import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";

import { behaviorSchema } from "../src/lib/behavior.js";
import { auth } from "./auth.js";
import { db } from "./db/drizzle.js";
import {
  bots,
  chatMessages,
  chatSessions,
  lorebooks,
  type BotRow,
  type BotDefinitionOverrides,
  type BotSnapshot,
  type ChatMessageRole,
  type ChatMessageRow,
  type ChatSessionRow,
  type LorebookRow,
  type LorebookSnapshot,
} from "./db/schema.js";
import { json, readJson } from "./http.js";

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
  /** When the session's bot/lorebook snapshot was captured. */
  snapshotAt: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface SessionDetail extends SessionSummary {
  messages: SessionMessage[];
  botSnapshot: BotSnapshot | null;
  botOverrides: BotDefinitionOverrides | null;
  lorebookSnapshot: LorebookSnapshot | null;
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
  };
}

function botSummary(
  session: ChatSessionRow,
  fallback: BotRow,
): SessionBotSummary {
  const snapshot = session.botSnapshot;
  if (!snapshot) return botSummaryFromRow(fallback);
  return {
    id: snapshot.id,
    slug: snapshot.slug,
    name: snapshot.name,
    avatarUrl: snapshot.avatarUrl,
    inChatName: snapshot.inChatName,
  };
}

function lorebookSummary(
  session: ChatSessionRow,
): SessionLorebookSummary | null {
  const snapshot = session.lorebookSnapshot;
  if (!snapshot) return null;
  return {
    id: snapshot.id,
    slug: snapshot.slug,
    name: snapshot.name,
    avatarUrl: snapshot.avatarUrl,
  };
}

function toMessage(row: ChatMessageRow): SessionMessage {
  return {
    id: row.id,
    role: row.role,
    content: row.content,
    createdAt: row.createdAt.getTime(),
  };
}

/**
 * Pick the opening line for a new session: the default greeting of the first
 * listed language, then any other language with a greeting.
 */
function firstGreeting(bot: BotRow): string | null {
  const byLanguage = bot.greetings ?? {};
  const languages = bot.languages ?? [];
  const order = [...new Set([...languages, ...Object.keys(byLanguage)])];

  for (const language of order) {
    const entry = byLanguage[language];
    if (!entry || !Array.isArray(entry.greetings) || entry.greetings.length === 0) {
      continue;
    }
    const index = Math.min(
      Math.max(Number.isFinite(entry.default) ? entry.default : 0, 0),
      entry.greetings.length - 1,
    );
    const text = entry.greetings[index]?.text?.trim();
    if (text) return text;
  }

  for (const entry of Object.values(byLanguage)) {
    for (const greeting of entry?.greetings ?? []) {
      const text = greeting?.text?.trim();
      if (text) return text;
    }
  }

  return null;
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
    systemPrompt: bot.systemPrompt,
    languages: bot.languages ?? [],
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
 * Freeze the current bot record and the lorebook it uses (when linked) for a
 * session. Later edits to either row stay out of the session until the user
 * calls `refreshSessionSnapshot`.
 */
async function captureSnapshots(
  bot: BotRow,
  capturedAt: Date,
): Promise<{
  botSnapshot: BotSnapshot;
  lorebookSnapshot: LorebookSnapshot | null;
}> {
  let lorebookSnapshot: LorebookSnapshot | null = null;
  if (bot.lorebookId) {
    const [book] = await db
      .select()
      .from(lorebooks)
      .where(eq(lorebooks.id, bot.lorebookId))
      .limit(1);
    if (book) lorebookSnapshot = snapshotLorebook(book, capturedAt);
  }
  return {
    botSnapshot: snapshotBot(bot, capturedAt),
    lorebookSnapshot,
  };
}

async function messagesFor(sessionId: string): Promise<ChatMessageRow[]> {
  return db
    .select()
    .from(chatMessages)
    .where(eq(chatMessages.sessionId, sessionId))
    .orderBy(asc(chatMessages.createdAt));
}

function summaryFromSession(
  session: ChatSessionRow,
  bot: BotRow,
  messageCount: number,
  lastMessage: string,
): SessionSummary {
  return {
    id: session.id,
    bot: botSummary(session, bot),
    lorebook: lorebookSummary(session),
    messageCount,
    lastMessage,
    snapshotAt: session.botSnapshot?.capturedAt ?? null,
    createdAt: session.createdAt.getTime(),
    updatedAt: session.updatedAt.getTime(),
  };
}

async function sessionDetail(
  session: ChatSessionRow,
  bot: BotRow,
): Promise<SessionDetail> {
  const messages = await messagesFor(session.id);
  return {
    ...summaryFromSession(
      session,
      bot,
      messages.length,
      messages.at(-1)?.content ?? "",
    ),
    messages: messages.map(toMessage),
    botSnapshot: session.botSnapshot ?? null,
    botOverrides: session.botOverrides ?? null,
    lorebookSnapshot: session.lorebookSnapshot ?? null,
  };
}

/** `GET /api/sessions` — the signed-in user's active sessions, most recent first. */
export async function listSessions(request: Request): Promise<Response> {
  const userId = await currentUserId(request);
  if (!userId) return json({ error: "Sign in to view your sessions." }, 401);

  const rows = await db
    .select({ session: chatSessions, bot: bots })
    .from(chatSessions)
    .innerJoin(bots, eq(chatSessions.botId, bots.id))
    .where(
      and(eq(chatSessions.userId, userId), isNull(chatSessions.archivedAt)),
    )
    .orderBy(desc(chatSessions.updatedAt))
    .limit(100);

  if (rows.length === 0) return json({ sessions: [] });

  const ids = rows.map((row) => row.session.id);
  const messages = await db
    .select({
      sessionId: chatMessages.sessionId,
      content: chatMessages.content,
    })
    .from(chatMessages)
    .where(inArray(chatMessages.sessionId, ids))
    .orderBy(asc(chatMessages.createdAt));

  const counts = new Map<string, number>();
  const lastMessage = new Map<string, string>();
  for (const message of messages) {
    counts.set(message.sessionId, (counts.get(message.sessionId) ?? 0) + 1);
    lastMessage.set(message.sessionId, message.content);
  }

  const sessions: SessionSummary[] = rows.map((row) =>
    summaryFromSession(
      row.session,
      row.bot,
      counts.get(row.session.id) ?? 0,
      lastMessage.get(row.session.id) ?? "",
    ),
  );

  return json({ sessions });
}

const openSchema = z.object({
  botSlug: z.string().trim().min(1).max(200),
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
        and(eq(chatSessions.userId, userId), eq(chatSessions.botId, bot.id)),
      )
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
    } = { archivedAt: null, updatedAt: now };
    if (!existing.botSnapshot) {
      const snapshots = await captureSnapshots(bot, now);
      patch.botSnapshot = snapshots.botSnapshot;
      patch.lorebookSnapshot = snapshots.lorebookSnapshot;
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
        createdAt: now,
        updatedAt: now,
      })
      .returning();
  } catch {
    // A concurrent request may have created the row between our lookup and
    // insert; the unique (user, bot) index keeps it to one session.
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

  const greeting = firstGreeting(bot);
  if (greeting) {
    await db.insert(chatMessages).values({
      id: crypto.randomUUID(),
      sessionId: id,
      role: "assistant",
      content: greeting,
      createdAt: now,
    });
  }

  return json(
    { session: await sessionDetail(created, bot), created: true },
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
    .innerJoin(bots, eq(chatSessions.botId, bots.id))
    .where(eq(chatSessions.id, id))
    .limit(1);

  if (!row || row.session.userId !== userId) {
    return json({ error: "Session not found." }, 404);
  }

  return json({ session: await sessionDetail(row.session, row.bot) });
}

const messageSchema = z.object({
  content: z.string().trim().min(1).max(8000),
});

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

  const now = new Date();
  const row: ChatMessageRow = {
    id: crypto.randomUUID(),
    sessionId: session.id,
    role: "user",
    content: parsed.data.content,
    createdAt: now,
  };

  try {
    await db.insert(chatMessages).values(row);
    await db
      .update(chatSessions)
      .set({ archivedAt: null, updatedAt: now })
      .where(eq(chatSessions.id, session.id));
  } catch {
    return json({ error: "Could not save the message. Try again." }, 500);
  }

  return json({ message: toMessage(row) }, 201);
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
  if (!bot) return json({ error: "Bot not found." }, 404);
  return json({ session: await sessionDetail(updated, bot) });
}
