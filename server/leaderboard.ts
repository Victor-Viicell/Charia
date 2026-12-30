import { eq, isNotNull, or, sql } from "drizzle-orm";

import { normalizeInkTier, type InkTierId } from "../src/lib/ink.js";
import { db } from "./db/drizzle.js";
import {
  bots,
  chatMessages,
  chatSessions,
  favorites,
  follows,
  lorebooks,
  reactions,
  user,
} from "./db/schema.js";
import { json } from "./http.js";

export interface LeaderboardEntry {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  plan: InkTierId;
  /** Bots + lorebooks owned by the creator. */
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

const count = () => sql<number>`count(*)`.mapWith(Number);

/** `GET /api/leaderboard` — creator metrics for every public user. */
export async function getLeaderboard(): Promise<Response> {
  const reactionTotals = () => ({
    likes: sql<number>`coalesce(sum(case when ${reactions.value} > 0 then 1 else 0 end), 0)`.mapWith(
      Number,
    ),
    dislikes: sql<number>`coalesce(sum(case when ${reactions.value} < 0 then 1 else 0 end), 0)`.mapWith(
      Number,
    ),
  });

  const [
    userRows,
    botRows,
    lorebookRows,
    followRows,
    sessionRows,
    messageRows,
    botReactionRows,
    lorebookReactionRows,
    botFavoriteRows,
    lorebookFavoriteRows,
  ] = await Promise.all([
    db
      .select({
        id: user.id,
        username: user.username,
        name: user.name,
        image: user.image,
        plan: user.plan,
      })
      .from(user)
      .where(isNotNull(user.username)),
    db
      .select({ ownerId: bots.ownerId, count: count() })
      .from(bots)
      .groupBy(bots.ownerId),
    db
      .select({ ownerId: lorebooks.ownerId, count: count() })
      .from(lorebooks)
      .groupBy(lorebooks.ownerId),
    db
      .select({ ownerId: follows.followingId, count: count() })
      .from(follows)
      .groupBy(follows.followingId),
    db
      .select({
        ownerId: bots.ownerId,
        sessions: count(),
        uniqueUsers: sql<number>`count(distinct ${chatSessions.userId})`.mapWith(
          Number,
        ),
      })
      .from(chatSessions)
      .innerJoin(bots, eq(chatSessions.botId, bots.id))
      .groupBy(bots.ownerId),
    db
      .select({ ownerId: bots.ownerId, messages: count() })
      .from(chatMessages)
      .innerJoin(chatSessions, eq(chatMessages.sessionId, chatSessions.id))
      .innerJoin(bots, eq(chatSessions.botId, bots.id))
      .groupBy(bots.ownerId),
    db
      .select({ ownerId: bots.ownerId, ...reactionTotals() })
      .from(reactions)
      .innerJoin(
        bots,
        or(
          eq(reactions.targetId, bots.slug),
          eq(reactions.targetId, bots.id),
        ),
      )
      .where(eq(reactions.targetType, "bot"))
      .groupBy(bots.ownerId),
    db
      .select({ ownerId: lorebooks.ownerId, ...reactionTotals() })
      .from(reactions)
      .innerJoin(
        lorebooks,
        or(
          eq(reactions.targetId, lorebooks.slug),
          eq(reactions.targetId, lorebooks.id),
        ),
      )
      .where(eq(reactions.targetType, "lorebook"))
      .groupBy(lorebooks.ownerId),
    db
      .select({ ownerId: bots.ownerId, count: count() })
      .from(favorites)
      .innerJoin(
        bots,
        or(eq(favorites.targetId, bots.slug), eq(favorites.targetId, bots.id)),
      )
      .where(eq(favorites.targetType, "bot"))
      .groupBy(bots.ownerId),
    db
      .select({ ownerId: lorebooks.ownerId, count: count() })
      .from(favorites)
      .innerJoin(
        lorebooks,
        or(
          eq(favorites.targetId, lorebooks.slug),
          eq(favorites.targetId, lorebooks.id),
        ),
      )
      .where(eq(favorites.targetType, "lorebook"))
      .groupBy(lorebooks.ownerId),
  ]);

  const entries = new Map<string, LeaderboardEntry>();
  for (const row of userRows) {
    const username = row.username?.trim();
    if (!username) continue;
    entries.set(row.id, {
      id: row.id,
      username,
      displayName: row.name || username,
      avatarUrl: row.image ?? null,
      plan: normalizeInkTier(row.plan),
      cards: 0,
      followers: 0,
      favorites: 0,
      likes: 0,
      dislikes: 0,
      sessions: 0,
      uniqueUsers: 0,
      messages: 0,
      messagesPerSession: 0,
      sessionsPerUser: 0,
      messagesPerCard: 0,
    });
  }

  for (const row of [...botRows, ...lorebookRows]) {
    const entry = entries.get(row.ownerId);
    if (entry) entry.cards += row.count;
  }
  for (const row of followRows) {
    const entry = entries.get(row.ownerId);
    if (entry) entry.followers = row.count;
  }
  for (const row of [...botReactionRows, ...lorebookReactionRows]) {
    const entry = entries.get(row.ownerId);
    if (entry) {
      entry.likes += row.likes;
      entry.dislikes += row.dislikes;
    }
  }
  for (const row of [...botFavoriteRows, ...lorebookFavoriteRows]) {
    const entry = entries.get(row.ownerId);
    if (entry) entry.favorites += row.count;
  }
  for (const row of sessionRows) {
    const entry = entries.get(row.ownerId);
    if (entry) {
      entry.sessions = row.sessions;
      entry.uniqueUsers = row.uniqueUsers;
    }
  }
  for (const row of messageRows) {
    const entry = entries.get(row.ownerId);
    if (entry) entry.messages = row.messages;
  }

  const leaderboard = [...entries.values()].map((entry) => ({
    ...entry,
    messagesPerSession:
      entry.sessions > 0 ? entry.messages / entry.sessions : 0,
    sessionsPerUser:
      entry.uniqueUsers > 0 ? entry.sessions / entry.uniqueUsers : 0,
    messagesPerCard: entry.cards > 0 ? entry.messages / entry.cards : 0,
  }));

  return json({ entries: leaderboard });
}
