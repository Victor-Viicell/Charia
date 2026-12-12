import { desc, eq } from "drizzle-orm";

import { lorebookFormSchema } from "../src/lib/schemas";
import { formatTag } from "../src/lib/tag-format";
import { auth } from "./auth";
import { db } from "./db/drizzle";
import { lorebooks, user, type LorebookRow } from "./db/schema";
import { json, readJson } from "./http";

type LorebookSummary = {
  id: string;
  slug: string;
  name: string;
  summary: string;
  tags: string[];
  visibility: string;
  byline: string;
  createdAt: number;
};

function slugify(value: string): string {
  return (
    value
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "untitled"
  );
}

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

function toSummary(row: LorebookRow, ownerName: string | null): LorebookSummary {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    summary: row.summary,
    tags: row.tags ?? [],
    visibility: row.visibility,
    byline: `@${ownerName ?? "creator"}`,
    createdAt: row.createdAt.getTime(),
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
    .select({ book: lorebooks, ownerName: user.name })
    .from(lorebooks)
    .leftJoin(user, eq(lorebooks.ownerId, user.id))
    .where(
      mine
        ? eq(lorebooks.ownerId, ownerId!)
        : eq(lorebooks.visibility, "public"),
    )
    .orderBy(desc(lorebooks.createdAt))
    .limit(100);

  return json({
    lorebooks: rows.map((row) => toSummary(row.book, row.ownerName)),
  });
}

/** `GET /api/lorebooks/:slug` — full lorebook record. */
export async function getLorebook(
  request: Request,
  slug: string,
): Promise<Response> {
  const [row] = await db
    .select({ book: lorebooks, ownerName: user.name })
    .from(lorebooks)
    .leftJoin(user, eq(lorebooks.ownerId, user.id))
    .where(eq(lorebooks.slug, slug))
    .limit(1);

  if (!row) return json({ error: "Lorebook not found." }, 404);

  if (row.book.visibility === "private") {
    const ownerId = await currentUserId(request);
    if (ownerId !== row.book.ownerId) {
      return json({ error: "Lorebook not found." }, 404);
    }
  }

  return json({
    lorebook: {
      ...row.book,
      byline: `@${row.ownerName ?? "creator"}`,
    },
  });
}

/** `POST /api/lorebooks` — create a lorebook for the signed-in user. */
export async function createLorebook(request: Request): Promise<Response> {
  const ownerId = await currentUserId(request);
  if (!ownerId) {
    return json({ error: "Sign in to publish a lorebook." }, 401);
  }

  const parsed = lorebookFormSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return json({ error: "Invalid lorebook.", issues: parsed.error.issues }, 400);
  }
  const data = parsed.data;

  const slug = await uniqueSlug(slugify(data.name));
  const now = new Date();
  const id = crypto.randomUUID();
  const tags = [...new Set(data.tags.map(formatTag).filter(Boolean))];

  await db.insert(lorebooks).values({
    id,
    slug,
    ownerId,
    name: data.name,
    summary: data.summary,
    body: data.body,
    tags,
    visibility: data.visibility,
    createdAt: now,
    updatedAt: now,
  });

  const [row] = await db
    .select({ book: lorebooks, ownerName: user.name })
    .from(lorebooks)
    .leftJoin(user, eq(lorebooks.ownerId, user.id))
    .where(eq(lorebooks.id, id))
    .limit(1);

  return json(
    {
      lorebook: {
        ...row.book,
        byline: `@${row.ownerName ?? "creator"}`,
      },
    },
    201,
  );
}
