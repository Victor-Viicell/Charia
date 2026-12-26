import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";

import { auth } from "./auth.js";
import { db } from "./db/drizzle.js";
import { favorites, reactions } from "./db/schema.js";
import { json, readJson } from "./http.js";

export type EngagementTargetType = "bot" | "lorebook";

export interface EngagementCounts {
  likes: number;
  dislikes: number;
  favorites: number;
}

export interface EngagementSummary extends EngagementCounts {
  myVote: -1 | 0 | 1;
  myFavorite: boolean;
}

const targetSchema = z.object({
  targetType: z.enum(["bot", "lorebook"]),
  targetId: z.string().trim().min(1).max(200),
});

const updateSchema = targetSchema.extend({
  vote: z.union([z.literal(-1), z.literal(0), z.literal(1)]).optional(),
  favorite: z.boolean().optional(),
});

async function currentUserId(request: Request): Promise<string | null> {
  const session = await auth.api.getSession({ headers: request.headers });
  return session?.user?.id ?? null;
}

/** Aggregated vote/favorite counts for a set of targets, keyed by target id. */
export async function engagementSummaries(
  targetType: EngagementTargetType,
  targetIds: string[],
): Promise<Map<string, EngagementCounts>> {
  const result = new Map<string, EngagementCounts>();
  if (targetIds.length === 0) return result;

  const [reactionRows, favoriteRows] = await Promise.all([
    db
      .select({
        targetId: reactions.targetId,
        value: reactions.value,
      })
      .from(reactions)
      .where(
        and(
          eq(reactions.targetType, targetType),
          inArray(reactions.targetId, targetIds),
        ),
      ),
    db
      .select({ targetId: favorites.targetId })
      .from(favorites)
      .where(
        and(
          eq(favorites.targetType, targetType),
          inArray(favorites.targetId, targetIds),
        ),
      ),
  ]);

  const ensure = (targetId: string) => {
    let entry = result.get(targetId);
    if (!entry) {
      entry = { likes: 0, dislikes: 0, favorites: 0 };
      result.set(targetId, entry);
    }
    return entry;
  };

  for (const row of reactionRows) {
    if (row.value > 0) ensure(row.targetId).likes += 1;
    else if (row.value < 0) ensure(row.targetId).dislikes += 1;
  }
  for (const row of favoriteRows) {
    ensure(row.targetId).favorites += 1;
  }
  return result;
}

/** Engagement for one target, including the signed-in viewer's own state. */
export async function engagementFor(
  targetType: EngagementTargetType,
  targetId: string,
  viewerId: string | null,
): Promise<EngagementSummary> {
  const [reactionRows, favoriteRows] = await Promise.all([
    db
      .select({
        userId: reactions.userId,
        value: reactions.value,
      })
      .from(reactions)
      .where(
        and(
          eq(reactions.targetType, targetType),
          eq(reactions.targetId, targetId),
        ),
      ),
    db
      .select({ userId: favorites.userId })
      .from(favorites)
      .where(
        and(
          eq(favorites.targetType, targetType),
          eq(favorites.targetId, targetId),
        ),
      ),
  ]);

  let likes = 0;
  let dislikes = 0;
  let myVote: -1 | 0 | 1 = 0;

  for (const row of reactionRows) {
    if (row.value > 0) likes += 1;
    else if (row.value < 0) dislikes += 1;
    if (viewerId && row.userId === viewerId) {
      myVote = row.value > 0 ? 1 : row.value < 0 ? -1 : 0;
    }
  }

  let myFavorite = false;
  for (const row of favoriteRows) {
    if (viewerId && row.userId === viewerId) myFavorite = true;
  }

  return {
    likes,
    dislikes,
    favorites: favoriteRows.length,
    myVote,
    myFavorite,
  };
}

/** `GET /api/engagement?targetType=bot&targetId=<slug>` */
export async function getEngagement(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const parsed = targetSchema.safeParse({
    targetType: url.searchParams.get("targetType") ?? undefined,
    targetId: url.searchParams.get("targetId") ?? undefined,
  });
  if (!parsed.success) {
    return json({ error: "Missing or invalid engagement target." }, 400);
  }
  const viewerId = await currentUserId(request);
  const summary = await engagementFor(
    parsed.data.targetType,
    parsed.data.targetId,
    viewerId,
  );
  return json({ engagement: summary });
}

/** `POST /api/engagement` — update the viewer's vote/favorite on a target. */
export async function updateEngagement(request: Request): Promise<Response> {
  const userId = await currentUserId(request);
  if (!userId) return json({ error: "Sign in to react to content." }, 401);

  const parsed = updateSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return json(
      { error: parsed.error.issues[0]?.message ?? "Invalid engagement." },
      400,
    );
  }
  const { targetType, targetId } = parsed.data;
  const now = new Date();

  try {
    if (parsed.data.vote !== undefined) {
      const vote = parsed.data.vote;
      if (vote === 0) {
        await db
          .delete(reactions)
          .where(
            and(
              eq(reactions.userId, userId),
              eq(reactions.targetType, targetType),
              eq(reactions.targetId, targetId),
            ),
          );
      } else {
        const [existing] = await db
          .select({ value: reactions.value })
          .from(reactions)
          .where(
            and(
              eq(reactions.userId, userId),
              eq(reactions.targetType, targetType),
              eq(reactions.targetId, targetId),
            ),
          )
          .limit(1);
        if (existing) {
          await db
            .update(reactions)
            .set({ value: vote })
            .where(
              and(
                eq(reactions.userId, userId),
                eq(reactions.targetType, targetType),
                eq(reactions.targetId, targetId),
              ),
            );
        } else {
          await db.insert(reactions).values({
            userId,
            targetType,
            targetId,
            value: vote,
            createdAt: now,
          });
        }
      }
    }

    if (parsed.data.favorite !== undefined) {
      if (parsed.data.favorite) {
        const [existing] = await db
          .select({ userId: favorites.userId })
          .from(favorites)
          .where(
            and(
              eq(favorites.userId, userId),
              eq(favorites.targetType, targetType),
              eq(favorites.targetId, targetId),
            ),
          )
          .limit(1);
        if (!existing) {
          await db.insert(favorites).values({
            userId,
            targetType,
            targetId,
            createdAt: now,
          });
        }
      } else {
        await db
          .delete(favorites)
          .where(
            and(
              eq(favorites.userId, userId),
              eq(favorites.targetType, targetType),
              eq(favorites.targetId, targetId),
            ),
          );
      }
    }
  } catch {
    return json({ error: "Could not save your reaction. Try again." }, 500);
  }

  const summary = await engagementFor(targetType, targetId, userId);
  return json({ engagement: summary });
}

/** `GET /api/favorites` — the viewer's favorited bot/lorebook ids. */
export async function listFavorites(request: Request): Promise<Response> {
  const userId = await currentUserId(request);
  if (!userId) return json({ error: "Sign in to view favorites." }, 401);

  const rows = await db
    .select({
      targetType: favorites.targetType,
      targetId: favorites.targetId,
    })
    .from(favorites)
    .where(eq(favorites.userId, userId));

  return json({ favorites: rows });
}
