import { and, desc, eq, inArray, or, sql } from "drizzle-orm";
import { z } from "zod";

import {
  DEFAULT_BEHAVIOR,
  behaviorSchema,
  buildSystemPrompt,
} from "../src/lib/behavior.js";
import { normalizeInkTier, type InkTierId } from "../src/lib/ink.js";
import { botFormSchema } from "../src/lib/schemas.js";
import { formatTag } from "../src/lib/tag-format.js";
import { isAdminEmail, sessionUser } from "./admin.js";
import { auth } from "./auth.js";
import { db } from "./db/drizzle.js";
import { bots, chatMessages, chatSessions, lorebooks, user, type BotRow } from "./db/schema.js";
import { engagementSummaries, type EngagementCounts } from "./engagement.js";
import { json, readJson } from "./http.js";
import { countTokens } from "./tokens.js";
import { utapi } from "./uploadthing.js";

type BotSummary = {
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
  ownerPlan: InkTierId | null;
  createdAt: number;
  totalTokens: number;
  likes: number;
  dislikes: number;
  favorites: number;
  sessions: number;
  messagesReceived: number;
};

interface BotSessionStats {
  sessions: number;
  messagesReceived: number;
}

/** How many sessions a bot has and how many messages users sent it. */
async function sessionStats(
  botIds: string[],
): Promise<Map<string, BotSessionStats>> {
  const result = new Map<string, BotSessionStats>();
  if (botIds.length === 0) return result;

  const ensure = (botId: string) => {
    let entry = result.get(botId);
    if (!entry) {
      entry = { sessions: 0, messagesReceived: 0 };
      result.set(botId, entry);
    }
    return entry;
  };

  const [sessionRows, messageRows] = await Promise.all([
    db
      .select({ botId: chatSessions.botId })
      .from(chatSessions)
      .where(inArray(chatSessions.botId, botIds)),
    db
      .select({ botId: chatSessions.botId })
      .from(chatMessages)
      .innerJoin(chatSessions, eq(chatMessages.sessionId, chatSessions.id))
      .where(
        and(
          inArray(chatSessions.botId, botIds),
          eq(chatMessages.role, "user"),
        ),
      ),
  ]);

  for (const row of sessionRows) ensure(row.botId).sessions += 1;
  for (const row of messageRows) ensure(row.botId).messagesReceived += 1;
  return result;
}

/** URL-safe public ID, shortened to stay convenient to copy and paste. */
function slugify(value: string): string {
  const slug = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
    .replace(/-+$/g, "");
  return slug || "untitled";
}

/** Return `base`, or `base-2`, `base-3`, … until it is unused. */
/**
 * Display names may repeat freely; only the public ID (slug) must be unique,
 * so collisions get a `-2`, `-3`, … suffix while the name stays untouched.
 */
async function uniqueSlug(base: string): Promise<string> {
  let candidate = base;
  let suffix = 1;
  for (;;) {
    const [existing] = await db
      .select({ id: bots.id })
      .from(bots)
      .where(eq(bots.slug, candidate))
      .limit(1);
    if (!existing) return candidate;
    suffix += 1;
    candidate = `${base}-${suffix}`;
  }
}

function ownerHandle(
  ownerName: string | null,
  ownerUsername: string | null,
): string {
  return ownerUsername ?? ownerName ?? "creator";
}

async function botTotalTokens(row: BotRow): Promise<number> {
  const hasRecordData = Boolean(
    row.systemPrompt ||
      row.scenario ||
      Object.keys(row.behavior ?? {}).length > 0,
  );
  const parsedBehavior = behaviorSchema.safeParse(row.behavior ?? {});
  const permanentSource =
    row.systemPrompt ||
    (hasRecordData
      ? buildSystemPrompt({
          description: row.description,
          scenario: row.scenario,
          behavior: parsedBehavior.success
            ? parsedBehavior.data
            : DEFAULT_BEHAVIOR,
          customInstruction: row.customInstruction,
        })
      : "");
  const greetingText = Object.values(row.greetings ?? {})
    .flatMap((entry) => entry.greetings.map((greeting) => greeting.text))
    .join("\n");
  const [permanent, greetings, description] = await Promise.all([
    countTokens(permanentSource),
    countTokens(greetingText),
    hasRecordData ? Promise.resolve(0) : countTokens(row.description),
  ]);
  return permanent + greetings + description;
}

async function toSummary(
  row: BotRow,
  ownerName: string | null,
  ownerUsername: string | null,
  ownerPlan: string | null,
  engagement: EngagementCounts = { likes: 0, dislikes: 0, favorites: 0 },
  stats: BotSessionStats = { sessions: 0, messagesReceived: 0 },
): Promise<BotSummary> {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    tagline: row.tagline,
    description: row.description,
    tags: row.tags ?? [],
    languages: row.languages ?? [],
    visibility: row.visibility,
    nsfw: row.nsfw,
    avatarUrl: row.avatarUrl,
    byline: row.anonymous
      ? "Anonymous"
      : `@${ownerHandle(ownerName, ownerUsername)}`,
    ownerUsername: row.anonymous ? null : ownerUsername,
    ownerPlan: row.anonymous ? null : normalizeInkTier(ownerPlan),
    createdAt: row.createdAt.getTime(),
    totalTokens: await botTotalTokens(row),
    likes: engagement.likes,
    dislikes: engagement.dislikes,
    favorites: engagement.favorites,
    sessions: stats.sessions,
    messagesReceived: stats.messagesReceived,
  };
}

async function currentUserId(request: Request): Promise<string | null> {
  const session = await auth.api.getSession({ headers: request.headers });
  return session?.user?.id ?? null;
}

/** `GET /api/bots` (public feed) and `?mine=1` (the caller's bots). */
export async function listBots(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const mine = url.searchParams.get("mine") === "1";

  const ownerId = mine ? await currentUserId(request) : null;
  if (mine && !ownerId) {
    return json({ error: "Sign in to view your bots." }, 401);
  }

  const rows = await db
    .select({
      bot: bots,
      ownerName: user.name,
      ownerUsername: user.username,
      ownerPlan: user.plan,
    })
    .from(bots)
    .leftJoin(user, eq(bots.ownerId, user.id))
    .where(
      mine
        ? eq(bots.ownerId, ownerId!)
        : and(
            eq(bots.visibility, "public"),
            // Catalog rule: bots need at least three tags to be listed. The
            // owner's own library (`mine`) still shows everything.
            sql`json_array_length(${bots.tags}) >= 3`,
          ),
    )
    .orderBy(desc(bots.createdAt))
    .limit(100);

  const [engagement, stats] = await Promise.all([
    engagementSummaries(
      "bot",
      rows.map((row) => row.bot.slug),
    ),
    sessionStats(rows.map((row) => row.bot.id)),
  ]);
  return json({
    bots: await Promise.all(
      rows.map((row) =>
        toSummary(
          row.bot,
          row.ownerName,
          row.ownerUsername,
          row.ownerPlan,
          engagement.get(row.bot.slug),
          stats.get(row.bot.id),
        ),
      ),
    ),
  });
}

/** `GET /api/bots/:slug` — full bot record. */
export async function getBot(request: Request, slug: string): Promise<Response> {
  const [row] = await db
    .select({
      bot: bots,
      ownerName: user.name,
      ownerUsername: user.username,
      ownerPlan: user.plan,
    })
    .from(bots)
    .leftJoin(user, eq(bots.ownerId, user.id))
    .where(eq(bots.slug, slug))
    .limit(1);

  if (!row) return json({ error: "Bot not found." }, 404);

  const viewer = await sessionUser(request);
  const ownerId = viewer?.id ?? null;
  const admin = Boolean(viewer && isAdminEmail(viewer.email));
  // Only private bots are hidden from other users; unlisted ones stay
  // reachable by direct link.
  if (
    row.bot.visibility === "private" &&
    ownerId !== row.bot.ownerId &&
    !admin
  ) {
    return json({ error: "Bot not found." }, 404);
  }

  const stats = (await sessionStats([row.bot.id])).get(row.bot.id);
  const linkedIds = row.bot.lorebookIds ?? [];
  const linkedBooks = linkedIds.length
    ? await db
        .select()
        .from(lorebooks)
        .where(inArray(lorebooks.id, linkedIds))
    : [];
  const booksById = new Map(linkedBooks.map((book) => [book.id, book]));

  return json({
    bot: {
      ...row.bot,
      linkedLorebooks: linkedIds
        .map((id) => booksById.get(id))
        .filter((book): book is (typeof linkedBooks)[number] => Boolean(book))
        .map((book) => ({
          id: book.id,
          slug: book.slug,
          name: book.name,
          avatarUrl: book.avatarUrl ?? null,
          entryCount: book.entries?.length ?? 0,
          nsfw: book.nsfw,
        })),
      isOwner: ownerId === row.bot.ownerId,
      byline: row.bot.anonymous
        ? "Anonymous"
        : `@${ownerHandle(row.ownerName, row.ownerUsername)}`,
      ownerUsername: row.bot.anonymous ? null : row.ownerUsername,
      ownerPlan: row.bot.anonymous
        ? null
        : normalizeInkTier(row.ownerPlan),
      sessions: stats?.sessions ?? 0,
      messagesReceived: stats?.messagesReceived ?? 0,
    },
  });
}

/** `POST /api/bots` — create a bot for the signed-in user. */
export async function createBot(request: Request): Promise<Response> {
  const ownerId = await currentUserId(request);
  if (!ownerId) {
    return json({ error: "Sign in to publish a bot." }, 401);
  }

  const raw = await readJson(request);
  const parsed = botFormSchema.safeParse(raw);
  if (!parsed.success) {
    return json({ error: "Invalid bot.", issues: parsed.error.issues }, 400);
  }
  const data = parsed.data;

  // `avatarUrl` and `avatarKey` are not part of the core form schema; validate
  // them separately. The key lets us delete the file if creation fails.
  const avatarUrlResult = z.url().nullish().safeParse(
    (raw as { avatarUrl?: unknown } | undefined)?.avatarUrl,
  );
  const avatarUrl = avatarUrlResult.success
    ? (avatarUrlResult.data ?? null)
    : null;
  const avatarKeyResult = z.string().min(1).max(512).nullish().safeParse(
    (raw as { avatarKey?: unknown } | undefined)?.avatarKey,
  );
  const avatarKey = avatarKeyResult.success
    ? (avatarKeyResult.data ?? null)
    : null;

  const slug = await uniqueSlug(slugify(data.name));
  const now = new Date();
  const id = crypto.randomUUID();
  const tags = [...new Set(data.tags.map(formatTag).filter(Boolean))];

  // Pasted public IDs resolve to internal lorebook IDs for snapshots. The list
  // is ordered; legacy single `lorebookId` is still accepted.
  const linkedLorebookIds: string[] = [];
  const requestedLorebookIds = [
    ...new Set(
      (data.lorebookIds ??
        (data.lorebookId ? [data.lorebookId] : [])
      ).filter((value): value is string => Boolean(value)),
    ),
  ].slice(0, 20);
  for (const rawId of requestedLorebookIds) {
    const [book] = await db
      .select({
        id: lorebooks.id,
        ownerId: lorebooks.ownerId,
        visibility: lorebooks.visibility,
      })
      .from(lorebooks)
      .where(or(eq(lorebooks.id, rawId), eq(lorebooks.slug, rawId)))
      .limit(1);
    if (!book || (book.visibility === "private" && book.ownerId !== ownerId)) {
      return json(
        { error: "Lorebook not found. Check its ID and try again." },
        400,
      );
    }
    if (!linkedLorebookIds.includes(book.id)) {
      linkedLorebookIds.push(book.id);
    }
  }

  try {
    await db.insert(bots).values({
      id,
      slug,
      ownerId,
      name: data.name,
      tagline: data.tagline,
      creatorNote: data.creatorNote,
      inChatName: data.inChatName,
      avatarUrl,
      avatarKey,
      lorebookId: linkedLorebookIds[0] ?? null,
      lorebookIds: linkedLorebookIds,
      tags,
      languages: data.languages,
      visibility: data.visibility,
      anonymous: data.anonymous,
      nsfw: data.nsfw,
      description: data.description,
      scenario: data.scenario,
      greetings: data.greetings,
      behavior: data.behavior,
      customInstruction: data.customInstruction,
      postHistoryInstruction: data.postHistoryInstruction,
      systemPrompt: buildSystemPrompt({
        description: data.description,
        scenario: data.scenario,
        behavior: data.behavior,
        customInstruction: data.customInstruction,
      }),
      createdAt: now,
      updatedAt: now,
    });
  } catch {
    // Don't leave an orphaned upload behind when the insert fails.
    if (avatarKey) {
      await utapi.deleteFiles(avatarKey).catch(() => undefined);
    }
    return json({ error: "Could not save the bot. Please try again." }, 500);
  }

  const [row] = await db
    .select({
      bot: bots,
      ownerName: user.name,
      ownerUsername: user.username,
      ownerPlan: user.plan,
    })
    .from(bots)
    .leftJoin(user, eq(bots.ownerId, user.id))
    .where(and(eq(bots.id, id), eq(bots.ownerId, ownerId)))
    .limit(1);

  return json(
    {
      bot: {
        ...row.bot,
        byline: `@${ownerHandle(row.ownerName, row.ownerUsername)}`,
        ownerUsername: row.ownerUsername,
        ownerPlan: normalizeInkTier(row.ownerPlan),
      },
    },
    201,
  );
}

/** `PATCH /api/bots/:slug` — update a bot the signed-in user owns. */
export async function updateBot(
  request: Request,
  slug: string,
): Promise<Response> {
  const viewer = await sessionUser(request);
  if (!viewer) {
    return json({ error: "Sign in to edit a bot." }, 401);
  }
  const ownerId = viewer.id;
  const admin = isAdminEmail(viewer.email);

  const [existing] = await db
    .select()
    .from(bots)
    .where(
      admin
        ? eq(bots.slug, slug)
        : and(eq(bots.slug, slug), eq(bots.ownerId, ownerId)),
    )
    .limit(1);
  if (!existing) return json({ error: "Bot not found." }, 404);

  const raw = await readJson(request);
  const parsed = botFormSchema.safeParse(raw);
  if (!parsed.success) {
    return json({ error: "Invalid bot.", issues: parsed.error.issues }, 400);
  }
  const data = parsed.data;

  const hasAvatarUrl =
    Boolean(raw) &&
    typeof raw === "object" &&
    "avatarUrl" in (raw as Record<string, unknown>);
  const hasAvatarKey =
    Boolean(raw) &&
    typeof raw === "object" &&
    "avatarKey" in (raw as Record<string, unknown>);
  const avatarUrlResult = z.url().nullish().safeParse(
    (raw as { avatarUrl?: unknown } | undefined)?.avatarUrl,
  );
  const avatarUrl = hasAvatarUrl && avatarUrlResult.success
    ? (avatarUrlResult.data ?? null)
    : existing.avatarUrl;
  const avatarKeyResult = z.string().min(1).max(512).nullish().safeParse(
    (raw as { avatarKey?: unknown } | undefined)?.avatarKey,
  );
  const avatarKey = hasAvatarKey && avatarKeyResult.success
    ? (avatarKeyResult.data ?? null)
    : avatarUrl !== existing.avatarUrl
      ? null
      : existing.avatarKey;

  const tags = [...new Set(data.tags.map(formatTag).filter(Boolean))];
  const linkedLorebookIds: string[] = [];
  const requestedLorebookIds = [
    ...new Set(
      (data.lorebookIds ??
        (data.lorebookId ? [data.lorebookId] : [])
      ).filter((value): value is string => Boolean(value)),
    ),
  ].slice(0, 20);
  for (const rawId of requestedLorebookIds) {
    const [book] = await db
      .select({
        id: lorebooks.id,
        ownerId: lorebooks.ownerId,
        visibility: lorebooks.visibility,
      })
      .from(lorebooks)
      .where(or(eq(lorebooks.id, rawId), eq(lorebooks.slug, rawId)))
      .limit(1);
    if (
      !book ||
      (book.visibility === "private" &&
        book.ownerId !== existing.ownerId &&
        !admin)
    ) {
      return json(
        { error: "Lorebook not found. Check its ID and try again." },
        400,
      );
    }
    if (!linkedLorebookIds.includes(book.id)) {
      linkedLorebookIds.push(book.id);
    }
  }

  let updated: BotRow | undefined;
  try {
    [updated] = await db
      .update(bots)
      .set({
        name: data.name,
        tagline: data.tagline,
        creatorNote: data.creatorNote,
        inChatName: data.inChatName,
        avatarUrl,
        avatarKey,
        lorebookId: linkedLorebookIds[0] ?? null,
        lorebookIds: linkedLorebookIds,
        tags,
        languages: data.languages,
        visibility: data.visibility,
        anonymous: data.anonymous,
        nsfw: data.nsfw,
        description: data.description,
        scenario: data.scenario,
        greetings: data.greetings,
        behavior: data.behavior,
        customInstruction: data.customInstruction,
        postHistoryInstruction: data.postHistoryInstruction,
        systemPrompt: buildSystemPrompt({
          description: data.description,
          scenario: data.scenario,
          behavior: data.behavior,
          customInstruction: data.customInstruction,
        }),
        updatedAt: new Date(),
      })
      .where(eq(bots.id, existing.id))
      .returning();
  } catch {
    return json({ error: "Could not save the bot. Please try again." }, 500);
  }
  if (!updated) return json({ error: "Bot not found." }, 404);

  if (existing.avatarKey && existing.avatarKey !== avatarKey) {
    await utapi.deleteFiles(existing.avatarKey).catch(() => undefined);
  }

  const [row] = await db
    .select({
      bot: bots,
      ownerName: user.name,
      ownerUsername: user.username,
      ownerPlan: user.plan,
    })
    .from(bots)
    .leftJoin(user, eq(bots.ownerId, user.id))
    .where(eq(bots.id, existing.id))
    .limit(1);

  return json({
    bot: {
      ...row.bot,
      byline: `@${ownerHandle(row.ownerName, row.ownerUsername)}`,
      ownerUsername: row.ownerUsername,
      ownerPlan: normalizeInkTier(row.ownerPlan),
    },
  });
}
