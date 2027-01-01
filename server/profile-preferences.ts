import { eq } from "drizzle-orm";
import { z } from "zod";

import { sessionUser } from "./admin.js";
import { db } from "./db/drizzle.js";
import { profilePreferences } from "./db/schema.js";
import { json, readJson } from "./http.js";

export type ProfileSort = "latest" | "alphabetical";

export interface ProfilePreferencesData {
  bio: string;
  followedTags: string[];
  blockedTags: string[];
  defaultSort: ProfileSort;
  preferredLanguage: string;
  showNsfw: boolean;
}

export const DEFAULT_PROFILE_PREFERENCES: ProfilePreferencesData = {
  bio: "",
  followedTags: [],
  blockedTags: [],
  defaultSort: "latest",
  preferredLanguage: "",
  showNsfw: true,
};

const preferencesSchema = z.object({
  bio: z
    .string()
    .trim()
    .max(280, "Keep the bio under 280 characters.")
    .optional(),
  followedTags: z.array(z.string().trim().min(1).max(60)).max(50).optional(),
  blockedTags: z.array(z.string().trim().min(1).max(60)).max(50).optional(),
  defaultSort: z.enum(["latest", "alphabetical"]).optional(),
  preferredLanguage: z.string().trim().max(60).optional(),
  showNsfw: z.boolean().optional(),
});

function normalizeTags(tags: string[]): string[] {
  return [
    ...new Set(tags.map((tag) => tag.trim()).filter(Boolean)),
  ].slice(0, 50);
}

function serialize(
  row: typeof profilePreferences.$inferSelect,
): ProfilePreferencesData {
  return {
    bio: row.bio ?? "",
    followedTags: row.followedTags ?? [],
    blockedTags: row.blockedTags ?? [],
    defaultSort: row.defaultSort === "alphabetical" ? "alphabetical" : "latest",
    preferredLanguage: row.preferredLanguage ?? "",
    showNsfw: row.showNsfw,
  };
}

async function currentUserId(request: Request): Promise<string | null> {
  const viewer = await sessionUser(request);
  return viewer?.id ?? null;
}

/** `GET /api/profile/preferences` — the signed-in user's saved preferences. */
export async function getProfilePreferences(
  request: Request,
): Promise<Response> {
  const userId = await currentUserId(request);
  if (!userId) {
    return json({ error: "Sign in to view your preferences." }, 401);
  }
  const [row] = await db
    .select()
    .from(profilePreferences)
    .where(eq(profilePreferences.userId, userId))
    .limit(1);
  return json({
    preferences: row ? serialize(row) : DEFAULT_PROFILE_PREFERENCES,
    stored: Boolean(row),
  });
}

/** `PUT /api/profile/preferences` — save account-level profile preferences. */
export async function updateProfilePreferences(
  request: Request,
): Promise<Response> {
  const userId = await currentUserId(request);
  if (!userId) {
    return json({ error: "Sign in to save your preferences." }, 401);
  }

  const parsed = preferencesSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return json(
      {
        error: parsed.error.issues[0]?.message ?? "Invalid preferences.",
        issues: parsed.error.issues,
      },
      400,
    );
  }

  const [existing] = await db
    .select()
    .from(profilePreferences)
    .where(eq(profilePreferences.userId, userId))
    .limit(1);
  const base = existing ? serialize(existing) : DEFAULT_PROFILE_PREFERENCES;
  const data = parsed.data;
  const next: ProfilePreferencesData = {
    bio: data.bio !== undefined ? data.bio : base.bio,
    followedTags:
      data.followedTags !== undefined
        ? normalizeTags(data.followedTags)
        : base.followedTags,
    blockedTags:
      data.blockedTags !== undefined
        ? normalizeTags(data.blockedTags)
        : base.blockedTags,
    defaultSort: data.defaultSort ?? base.defaultSort,
    preferredLanguage:
      data.preferredLanguage !== undefined
        ? data.preferredLanguage
        : base.preferredLanguage,
    showNsfw: data.showNsfw ?? base.showNsfw,
  };

  const now = new Date();
  await db
    .insert(profilePreferences)
    .values({ userId, ...next, updatedAt: now })
    .onConflictDoUpdate({
      target: profilePreferences.userId,
      set: { ...next, updatedAt: now },
    });

  return json({ preferences: next });
}
