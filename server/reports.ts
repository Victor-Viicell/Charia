import { and, eq } from "drizzle-orm";
import { z } from "zod";

import { auth } from "./auth.js";
import { db } from "./db/drizzle.js";
import {
  bots,
  comments,
  lorebooks,
  reports,
  user,
  type ReportRow,
} from "./db/schema.js";
import { json, readJson } from "./http.js";
import { utapi } from "./uploadthing.js";

const reportImageSchema = z.object({
  url: z.url(),
  key: z.string().trim().min(1).max(512),
});

const reportSchema = z.object({
  targetType: z.enum(["bot", "lorebook", "user", "tag", "comment"]),
  targetId: z.string().trim().min(1).max(200),
  reason: z.enum([
    "copyright",
    "stolen_media",
    "real_person_privacy",
    "impersonation",
    "other",
  ]),
  details: z.string().trim().max(1000).optional().default(""),
  images: z.array(reportImageSchema).max(4).optional().default([]),
});

async function deleteImageKeys(keys: string[]): Promise<void> {
  if (keys.length === 0) return;
  await utapi.deleteFiles(keys).catch(() => undefined);
}

async function currentUserId(request: Request): Promise<string | null> {
  const session = await auth.api.getSession({ headers: request.headers });
  return session?.user?.id ?? null;
}

/**
 * Resolve the owner of the reported target, or null when it has none (tags,
 * statically seeded catalog items). Callers fall back to the reporter id so
 * the NOT NULL `target_user_id` column stays satisfied.
 */
async function resolveTargetOwner(
  targetType: ReportRow["targetType"],
  targetId: string,
): Promise<string | null> {
  if (targetType === "bot") {
    const [row] = await db
      .select({ ownerId: bots.ownerId })
      .from(bots)
      .where(eq(bots.slug, targetId))
      .limit(1);
    return row?.ownerId ?? null;
  }
  if (targetType === "lorebook") {
    const [row] = await db
      .select({ ownerId: lorebooks.ownerId })
      .from(lorebooks)
      .where(eq(lorebooks.slug, targetId))
      .limit(1);
    return row?.ownerId ?? null;
  }
  if (targetType === "comment") {
    const [row] = await db
      .select({ userId: comments.userId })
      .from(comments)
      .where(eq(comments.id, targetId))
      .limit(1);
    return row?.userId ?? null;
  }
  if (targetType === "user") {
    const [row] = await db
      .select({ id: user.id })
      .from(user)
      .where(eq(user.username, targetId))
      .limit(1);
    return row?.id ?? null;
  }
  return null;
}

/** `POST /api/reports` — file a moderation report for any reported target. */
export async function createReport(request: Request): Promise<Response> {
  const reporterId = await currentUserId(request);
  if (!reporterId) {
    return json({ error: "Sign in to report content." }, 401);
  }

  const parsed = reportSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return json(
      {
        error: parsed.error.issues[0]?.message ?? "Invalid report.",
        issues: parsed.error.issues,
      },
      400,
    );
  }

  const { targetType, targetId, reason, details, images } = parsed.data;
  const ownerId = await resolveTargetOwner(targetType, targetId);
  const targetUserId = ownerId ?? reporterId;

  if (ownerId === reporterId) {
    await deleteImageKeys(images.map((image) => image.key));
    return json(
      {
        error:
          targetType === "user"
            ? "You can't report your own profile."
            : "You can't report your own content.",
      },
      400,
    );
  }

  const [existing] = await db
    .select({ id: reports.id })
    .from(reports)
    .where(
      and(
        eq(reports.reporterId, reporterId),
        eq(reports.targetType, targetType),
        eq(reports.targetId, targetId),
        eq(reports.status, "open"),
      ),
    )
    .limit(1);
  if (existing) {
    await deleteImageKeys(images.map((image) => image.key));
    return json({ ok: true, duplicate: true, id: existing.id });
  }

  const row: ReportRow = {
    id: crypto.randomUUID(),
    reporterId,
    targetUserId,
    targetType,
    targetId,
    reason,
    details,
    images,
    status: "open",
    createdAt: new Date(),
  };

  try {
    await db.insert(reports).values(row);
  } catch {
    await deleteImageKeys(images.map((image) => image.key));
    return json({ error: "Could not send the report. Please try again." }, 500);
  }

  return json({ ok: true, duplicate: false, id: row.id }, 201);
}
