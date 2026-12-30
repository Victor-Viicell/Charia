import { asc, isNotNull, sql } from "drizzle-orm";

import { normalizeInkTier, type InkTierId } from "../src/lib/ink.js";
import { db } from "./db/drizzle.js";
import { user } from "./db/schema.js";
import { json } from "./http.js";

export interface PublicUser {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  plan: InkTierId;
  createdAt: number;
}

type UserRow = typeof user.$inferSelect;

function toPublicUser(row: UserRow): PublicUser | null {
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

/** `GET /api/users` — public user directory. */
export async function listUsers(): Promise<Response> {
  const rows = await db
    .select()
    .from(user)
    .where(isNotNull(user.username))
    .orderBy(asc(user.name));
  const users = rows
    .map(toPublicUser)
    .filter((entry): entry is PublicUser => entry !== null);
  return json({ users });
}

/** `GET /api/users/:username` — one public profile. */
export async function getUser(
  _request: Request,
  username: string,
): Promise<Response> {
  const needle = username.trim().toLowerCase();
  if (!needle) return json({ error: "Missing username." }, 400);

  const [row] = await db
    .select()
    .from(user)
    .where(sql`lower(${user.username}) = ${needle}`)
    .limit(1);

  if (!row) return json({ error: "User not found." }, 404);
  const profile = toPublicUser(row);
  if (!profile) return json({ error: "User not found." }, 404);
  return json({ user: profile });
}
