import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";

import { normalizeInkTier, type InkTierId } from "../src/lib/ink.js";
import { lorebookFormSchema } from "../src/lib/schemas.js";
import { formatTag } from "../src/lib/tag-format.js";
import { isAdminEmail, sessionUser } from "./admin.js";
import { auth } from "./auth.js";
import { db } from "./db/drizzle.js";
import { lorebooks, user, type LorebookRow } from "./db/schema.js";
import { engagementSummaries, type EngagementCounts } from "./engagement.js";
import { json, readJson } from "./http.js";
import { countTokens } from "./tokens.js";
import { utapi } from "./uploadthing.js";

type LorebookSummary = {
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
  ownerPlan: InkTierId | null;
  entryCount: number;
  createdAt: number;
  totalTokens: number;
  likes: number;
  dislikes: number;
  favorites: number;
};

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

/**
 * Display names may repeat freely; only the public ID (slug) must be unique,
 * so collisions get a `-2`, `-3`, … suffix while the name stays untouched.
 */
async function uniqueSlug(base: string): Promise<string> {
  let candidate = base;
  let suffix = 1;
  for (;;) {
    const [existing] = await db
      .select({ id: lorebooks.id })
      .from(lorebooks)
      .where(eq(lorebooks.slug, candidate))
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

async function toSummary(
  row: LorebookRow,
  ownerName: string | null,
  ownerUsername: string | null,
  ownerPlan: string | null,
  engagement: EngagementCounts = { likes: 0, dislikes: 0, favorites: 0 },
): Promise<LorebookSummary> {
  const entries = row.entries ?? [];
  const entryTokens = await Promise.all(
    entries.map((entry) => countTokens(entry.content)),
  );
  const totalTokens = entryTokens.reduce((sum, value) => sum + value, 0);
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    summary: row.summary,
    tags: row.tags ?? [],
    languages: row.languages?.length ? row.languages : ["English"],
    visibility: row.visibility,
    nsfw: row.nsfw,
    avatarUrl: row.avatarUrl,
    byline: row.anonymous
      ? "Anonymous"
      : `@${ownerHandle(ownerName, ownerUsername)}`,
    ownerUsername: row.anonymous ? null : ownerUsername,
    ownerPlan: row.anonymous ? null : normalizeInkTier(ownerPlan),
    entryCount: entries.length,
    createdAt: row.createdAt.getTime(),
    totalTokens,
    likes: engagement.likes,
    dislikes: engagement.dislikes,
    favorites: engagement.favorites,
  };
}

async function currentUserId(request: Request): Promise<string | null> {
  const session = await auth.api.getSession({ headers: request.headers });
  return session?.user?.id ?? null;
}

/** `GET /api/lorebooks` (public) and `?mine=1`. */
export async function listLorebooks(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const mine = url.searchParams.get("mine") === "1";

  const ownerId = mine ? await currentUserId(request) : null;
  if (mine && !ownerId) {
    return json({ error: "Sign in to view your lorebooks." }, 401);
  }

  const rows = await db
    .select({
      book: lorebooks,
      ownerName: user.name,
      ownerUsername: user.username,
      ownerPlan: user.plan,
    })
    .from(lorebooks)
    .leftJoin(user, eq(lorebooks.ownerId, user.id))
    .where(
      mine
        ? eq(lorebooks.ownerId, ownerId!)
        : and(
            eq(lorebooks.visibility, "public"),
            // Same catalog rule as bots: three tags to appear in the public feed.
            sql`json_array_length(${lorebooks.tags}) >= 3`,
          ),
    )
    .orderBy(desc(lorebooks.createdAt))
    .limit(100);

  const engagement = await engagementSummaries(
    "lorebook",
    rows.map((row) => row.book.slug),
  );
  return json({
    lorebooks: await Promise.all(
      rows.map((row) =>
        toSummary(
          row.book,
          row.ownerName,
          row.ownerUsername,
          row.ownerPlan,
          engagement.get(row.book.slug),
        ),
      ),
    ),
  });
}

/** `GET /api/lorebooks/:slug` — full lorebook record. */
export async function getLorebook(
  request: Request,
  slug: string,
): Promise<Response> {
  const [row] = await db
    .select({
      book: lorebooks,
      ownerName: user.name,
      ownerUsername: user.username,
      ownerPlan: user.plan,
    })
    .from(lorebooks)
    .leftJoin(user, eq(lorebooks.ownerId, user.id))
    .where(eq(lorebooks.slug, slug))
    .limit(1);

  if (!row) return json({ error: "Lorebook not found." }, 404);

  const viewer = await sessionUser(request);
  const ownerId = viewer?.id ?? null;
  const admin = Boolean(viewer && isAdminEmail(viewer.email));
  if (
    row.book.visibility === "private" &&
    ownerId !== row.book.ownerId &&
    !admin
  ) {
    return json({ error: "Lorebook not found." }, 404);
  }

  return json({
    lorebook: {
      ...row.book,
      isOwner: ownerId === row.book.ownerId,
      settings: {
        scanDepth: row.book.scanDepth,
        tokenBudget: row.book.tokenBudget,
        recursive: row.book.recursive,
      },
      byline: row.book.anonymous
        ? "Anonymous"
        : `@${ownerHandle(row.ownerName, row.ownerUsername)}`,
      ownerUsername: row.book.anonymous ? null : row.ownerUsername,
      ownerPlan: row.book.anonymous
        ? null
        : normalizeInkTier(row.ownerPlan),
    },
  });
}

/** `POST /api/lorebooks` — create a lorebook for the signed-in user. */
export async function createLorebook(request: Request): Promise<Response> {
  const ownerId = await currentUserId(request);
  if (!ownerId) {
    return json({ error: "Sign in to publish a lorebook." }, 401);
  }

  const raw = await readJson(request);
  const parsed = lorebookFormSchema.safeParse(raw);
  if (!parsed.success) {
    return json(
      { error: "Invalid lorebook.", issues: parsed.error.issues },
      400,
    );
  }
  const data = parsed.data;

  // Avatar fields are validated separately from the form schema.
  const avatarUrlResult = z.url().nullish().safeParse(
    (raw as { avatarUrl?: unknown } | undefined)?.avatarUrl,
  );
  const avatarUrl = avatarUrlResult.success
    ? (avatarUrlResult.data ?? null)
    : null;
  const avatarKeyResult = z
    .string()
    .min(1)
    .max(512)
    .nullish()
    .safeParse((raw as { avatarKey?: unknown } | undefined)?.avatarKey);
  const avatarKey = avatarKeyResult.success
    ? (avatarKeyResult.data ?? null)
    : null;

  const slug = await uniqueSlug(slugify(data.name));
  const now = new Date();
  const id = crypto.randomUUID();
  const tags = [...new Set(data.tags.map(formatTag).filter(Boolean))];

  try {
    await db.insert(lorebooks).values({
      id,
      slug,
      ownerId,
      name: data.name,
      summary: data.summary,
      creatorNote: data.creatorNote,
      avatarUrl,
      avatarKey,
      // Legacy blob kept for older readers; entries are canonical now.
      body: data.entries[0]?.content ?? "",
      tags,
      languages: data.languages,
      visibility: data.visibility,
      anonymous: data.anonymous,
      nsfw: data.nsfw,
      scanDepth: data.settings.scanDepth,
      tokenBudget: data.settings.tokenBudget,
      recursive: data.settings.recursive,
      entries: data.entries,
      createdAt: now,
      updatedAt: now,
    });
  } catch {
    if (avatarKey) {
      await utapi.deleteFiles(avatarKey).catch(() => undefined);
    }
    return json(
      { error: "Could not save the lorebook. Please try again." },
      500,
    );
  }

  const [row] = await db
    .select({
      book: lorebooks,
      ownerName: user.name,
      ownerUsername: user.username,
      ownerPlan: user.plan,
    })
    .from(lorebooks)
    .leftJoin(user, eq(lorebooks.ownerId, user.id))
    .where(and(eq(lorebooks.id, id), eq(lorebooks.ownerId, ownerId)))
    .limit(1);

  return json(
    {
      lorebook: {
        ...row.book,
        settings: {
          scanDepth: row.book.scanDepth,
          tokenBudget: row.book.tokenBudget,
          recursive: row.book.recursive,
        },
        byline: `@${ownerHandle(row.ownerName, row.ownerUsername)}`,
        ownerUsername: row.ownerUsername,
        ownerPlan: normalizeInkTier(row.ownerPlan),
      },
    },
    201,
  );
}

/** `PATCH /api/lorebooks/:slug` — update a lorebook the signed-in user owns. */
export async function updateLorebook(
  request: Request,
  slug: string,
): Promise<Response> {
  const viewer = await sessionUser(request);
  if (!viewer) {
    return json({ error: "Sign in to edit a lorebook." }, 401);
  }
  const ownerId = viewer.id;
  const admin = isAdminEmail(viewer.email);

  const [existing] = await db
    .select()
    .from(lorebooks)
    .where(
      admin
        ? eq(lorebooks.slug, slug)
        : and(eq(lorebooks.slug, slug), eq(lorebooks.ownerId, ownerId)),
    )
    .limit(1);
  if (!existing) return json({ error: "Lorebook not found." }, 404);

  const raw = await readJson(request);
  const parsed = lorebookFormSchema.safeParse(raw);
  if (!parsed.success) {
    return json(
      { error: "Invalid lorebook.", issues: parsed.error.issues },
      400,
    );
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
  const avatarKeyResult = z
    .string()
    .min(1)
    .max(512)
    .nullish()
    .safeParse((raw as { avatarKey?: unknown } | undefined)?.avatarKey);
  const avatarKey = hasAvatarKey && avatarKeyResult.success
    ? (avatarKeyResult.data ?? null)
    : avatarUrl !== existing.avatarUrl
      ? null
      : existing.avatarKey;

  const tags = [...new Set(data.tags.map(formatTag).filter(Boolean))];

  let updated: LorebookRow | undefined;
  try {
    [updated] = await db
      .update(lorebooks)
      .set({
        name: data.name,
        summary: data.summary,
        creatorNote: data.creatorNote,
        avatarUrl,
        avatarKey,
        body: data.entries[0]?.content ?? "",
        tags,
        languages: data.languages,
        visibility: data.visibility,
        anonymous: data.anonymous,
        nsfw: data.nsfw,
        scanDepth: data.settings.scanDepth,
        tokenBudget: data.settings.tokenBudget,
        recursive: data.settings.recursive,
        entries: data.entries,
        updatedAt: new Date(),
      })
      .where(eq(lorebooks.id, existing.id))
      .returning();
  } catch {
    return json(
      { error: "Could not save the lorebook. Please try again." },
      500,
    );
  }
  if (!updated) return json({ error: "Lorebook not found." }, 404);

  if (existing.avatarKey && existing.avatarKey !== avatarKey) {
    await utapi.deleteFiles(existing.avatarKey).catch(() => undefined);
  }

  const [row] = await db
    .select({
      book: lorebooks,
      ownerName: user.name,
      ownerUsername: user.username,
      ownerPlan: user.plan,
    })
    .from(lorebooks)
    .leftJoin(user, eq(lorebooks.ownerId, user.id))
    .where(eq(lorebooks.id, existing.id))
    .limit(1);

  return json({
    lorebook: {
      ...row.book,
      settings: {
        scanDepth: row.book.scanDepth,
        tokenBudget: row.book.tokenBudget,
        recursive: row.book.recursive,
      },
      byline: `@${ownerHandle(row.ownerName, row.ownerUsername)}`,
      ownerUsername: row.ownerUsername,
      ownerPlan: normalizeInkTier(row.ownerPlan),
    },
  });
}
