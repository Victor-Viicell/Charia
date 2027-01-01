import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";

import { normalizeInkTier, type InkTierId } from "../src/lib/ink.js";
import { auth } from "./auth.js";
import { db } from "./db/drizzle.js";
import { follows, user } from "./db/schema.js";
import { json, readJson } from "./http.js";
import { createNotification } from "./notifications.js";
import type { PublicUser } from "./users.js";

async function currentUserId(request: Request): Promise<string | null> {
  const session = await auth.api.getSession({ headers: request.headers });
  return session?.user?.id ?? null;
}

async function findUserByUsername(
  username: string,
): Promise<typeof user.$inferSelect | null> {
  const needle = username.trim().toLowerCase();
  if (!needle) return null;
  const [row] = await db
    .select()
    .from(user)
    .where(sql`lower(${user.username}) = ${needle}`)
    .limit(1);
  return row ?? null;
}

function publicUser(row: {
  id: string;
  username: string | null;
  name: string;
  image: string | null;
  plan: string | null;
  createdAt: Date;
}): PublicUser | null {
  const username = row.username?.trim();
  if (!username) return null;
  return {
    id: row.id,
    username,
    displayName: row.name || username,
    avatarUrl: row.image ?? null,
    plan: normalizeInkTier(row.plan),
    createdAt: row.createdAt.getTime(),
  };
}

const followSchema = z.object({
  username: z.string().trim().min(1).max(64),
  follow: z.boolean(),
});

/** `GET /api/follows?username=<handle>` — followers/following lists and counts. */
export async function getFollows(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const username = url.searchParams.get("username") ?? "";
  const profile = await findUserByUsername(username);
  if (!profile) return json({ error: "User not found." }, 404);

  const viewerId = await currentUserId(request);

  const followerRows = await db
    .select({
      id: user.id,
      username: user.username,
      name: user.name,
      image: user.image,
      plan: user.plan,
      createdAt: user.createdAt,
    })
    .from(follows)
    .innerJoin(user, eq(follows.followerId, user.id))
    .where(eq(follows.followingId, profile.id));

  const followingRows = await db
    .select({
      id: user.id,
      username: user.username,
      name: user.name,
      image: user.image,
      plan: user.plan,
      createdAt: user.createdAt,
    })
    .from(follows)
    .innerJoin(user, eq(follows.followingId, user.id))
    .where(eq(follows.followerId, profile.id));

  let isFollowing = false;
  if (viewerId) {
    const [own] = await db
      .select({ followingId: follows.followingId })
      .from(follows)
      .where(
        and(
          eq(follows.followerId, viewerId),
          eq(follows.followingId, profile.id),
        ),
      )
      .limit(1);
    isFollowing = Boolean(own);
  }

  const followers = followerRows
    .map(publicUser)
    .filter((entry): entry is PublicUser => entry !== null);
  const following = followingRows
    .map(publicUser)
    .filter((entry): entry is PublicUser => entry !== null);

  return json({
    followers,
    following,
    followerCount: followers.length,
    followingCount: following.length,
    isFollowing,
  });
}

/** `POST /api/follows` — follow or unfollow a creator. */
export async function setFollow(request: Request): Promise<Response> {
  const viewerId = await currentUserId(request);
  if (!viewerId) return json({ error: "Sign in to follow creators." }, 401);

  const parsed = followSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return json(
      { error: parsed.error.issues[0]?.message ?? "Invalid follow request." },
      400,
    );
  }

  const target = await findUserByUsername(parsed.data.username);
  if (!target) return json({ error: "User not found." }, 404);
  if (target.id === viewerId) {
    return json({ error: "You cannot follow yourself." }, 400);
  }

  let createdFollow = false;
  try {
    if (parsed.data.follow) {
      const [existing] = await db
        .select({ followingId: follows.followingId })
        .from(follows)
        .where(
          and(
            eq(follows.followerId, viewerId),
            eq(follows.followingId, target.id),
          ),
        )
        .limit(1);
      if (!existing) {
        await db.insert(follows).values({
          followerId: viewerId,
          followingId: target.id,
          createdAt: new Date(),
        });
        createdFollow = true;
      }
    } else {
      await db
        .delete(follows)
        .where(
          and(
            eq(follows.followerId, viewerId),
            eq(follows.followingId, target.id),
          ),
        );
    }
  } catch {
    return json({ error: "Could not update follow. Try again." }, 500);
  }

  if (createdFollow) {
    try {
      const [viewer] = await db
        .select({ username: user.username, name: user.name })
        .from(user)
        .where(eq(user.id, viewerId))
        .limit(1);
      await createNotification({
        userId: target.id,
        actorId: viewerId,
        type: "follow",
        targetType: "user",
        targetId: viewer?.username ?? viewerId,
        targetName: viewer?.name ?? "Someone",
      });
    } catch {
      // Best-effort notification only.
    }
  }

  return json({ ok: true, following: parsed.data.follow });
}
