import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";

import { normalizeInkTier } from "../src/lib/ink.js";
import { auth } from "./auth.js";
import { db } from "./db/drizzle.js";
import { blocks, user } from "./db/schema.js";
import { json, readJson } from "./http.js";
import type { PublicUser } from "./users.js";

async function currentUserId(request: Request): Promise<string | null> {
  const session = await auth.api.getSession({ headers: request.headers });
  return session?.user?.id ?? null;
}

const blockSchema = z.object({
  username: z.string().trim().min(1).max(64),
  block: z.boolean(),
});

/** `GET /api/blocks` — creators the signed-in user has blocked. */
export async function listBlocks(request: Request): Promise<Response> {
  const userId = await currentUserId(request);
  if (!userId) return json({ error: "Sign in to view blocked users." }, 401);

  const rows = await db
    .select({
      id: user.id,
      username: user.username,
      name: user.name,
      image: user.image,
      plan: user.plan,
      createdAt: user.createdAt,
    })
    .from(blocks)
    .innerJoin(user, eq(blocks.blockedId, user.id))
    .where(eq(blocks.blockerId, userId));

  const blocked = rows
    .filter((row) => row.username?.trim())
    .map<PublicUser>((row) => ({
      id: row.id,
      username: row.username!.trim(),
      displayName: row.name || row.username!.trim(),
      avatarUrl: row.image ?? null,
      plan: normalizeInkTier(row.plan),
      createdAt: row.createdAt.getTime(),
    }));
  return json({ blocked });
}

/** `POST /api/blocks` — block or unblock a creator by username. */
export async function setBlock(request: Request): Promise<Response> {
  const userId = await currentUserId(request);
  if (!userId) return json({ error: "Sign in to block creators." }, 401);

  const parsed = blockSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return json(
      { error: parsed.error.issues[0]?.message ?? "Invalid block request." },
      400,
    );
  }

  const needle = parsed.data.username.toLowerCase();
  const [target] = await db
    .select({ id: user.id })
    .from(user)
    .where(sql`lower(${user.username}) = ${needle}`)
    .limit(1);
  if (!target) return json({ error: "User not found." }, 404);
  if (target.id === userId) {
    return json({ error: "You cannot block yourself." }, 400);
  }

  if (parsed.data.block) {
    const [existing] = await db
      .select({ blockedId: blocks.blockedId })
      .from(blocks)
      .where(
        and(eq(blocks.blockerId, userId), eq(blocks.blockedId, target.id)),
      )
      .limit(1);
    if (!existing) {
      await db.insert(blocks).values({
        blockerId: userId,
        blockedId: target.id,
        createdAt: new Date(),
      });
    }
  } else {
    await db
      .delete(blocks)
      .where(
        and(eq(blocks.blockerId, userId), eq(blocks.blockedId, target.id)),
      );
  }

  return json({ ok: true, blocked: parsed.data.block });
}
