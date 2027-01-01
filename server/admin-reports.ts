import { desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";

import { requireAdmin } from "./admin.js";
import { db } from "./db/drizzle.js";
import { bots, lorebooks, reports, user } from "./db/schema.js";
import { json, readJson } from "./http.js";
import { utapi } from "./uploadthing.js";

const statusSchema = z.enum(["open", "resolved", "dismissed"]);

interface ReportUserInfo {
  id: string;
  name: string;
  username: string | null;
  email: string;
}

/** Resolve a readable name for each report's target in one batch per type. */
async function targetNames(reports: { targetType: string; targetId: string | null }[]) {
  const names = new Map<string, string>();
  const keys = (type: string) =>
    [
      ...new Set(
        reports
          .filter((report) => report.targetType === type && report.targetId)
          .map((report) => report.targetId as string),
      ),
    ];

  const botSlugs = keys("bot");
  if (botSlugs.length) {
    const rows = await db
      .select({ slug: bots.slug, name: bots.name })
      .from(bots)
      .where(inArray(bots.slug, botSlugs));
    for (const row of rows) names.set(`bot:${row.slug}`, row.name);
  }

  const lorebookSlugs = keys("lorebook");
  if (lorebookSlugs.length) {
    const rows = await db
      .select({ slug: lorebooks.slug, name: lorebooks.name })
      .from(lorebooks)
      .where(inArray(lorebooks.slug, lorebookSlugs));
    for (const row of rows) names.set(`lorebook:${row.slug}`, row.name);
  }

  const usernames = keys("user");
  if (usernames.length) {
    const rows = await db
      .select({ username: user.username, name: user.name })
      .from(user)
      .where(inArray(user.username, usernames));
    for (const row of rows) {
      if (row.username) names.set(`user:${row.username}`, row.name);
    }
  }

  return names;
}

async function userInfos(ids: string[]): Promise<Map<string, ReportUserInfo>> {
  const unique = [...new Set(ids.filter(Boolean))];
  if (unique.length === 0) return new Map();
  const rows = await db
    .select({
      id: user.id,
      name: user.name,
      username: user.username,
      email: user.email,
    })
    .from(user)
    .where(inArray(user.id, unique));
  return new Map(rows.map((row) => [row.id, row]));
}

async function serializeReports(
  rows: (typeof reports.$inferSelect)[],
): Promise<unknown[]> {
  const [names, infos] = await Promise.all([
    targetNames(rows),
    userInfos(rows.flatMap((row) => [row.reporterId, row.targetUserId])),
  ]);
  return rows.map((row) => ({
    ...row,
    createdAt: row.createdAt.getTime(),
    reporter: infos.get(row.reporterId) ?? null,
    targetUser: infos.get(row.targetUserId) ?? null,
    targetName: row.targetId
      ? (names.get(`${row.targetType}:${row.targetId}`) ?? null)
      : null,
  }));
}

/** `GET /api/admin/reports` — every report, newest first. */
export async function adminListReports(request: Request): Promise<Response> {
  const guard = await requireAdmin(request);
  if (!guard.ok) return guard.response;

  const rows = await db
    .select()
    .from(reports)
    .orderBy(desc(reports.createdAt))
    .limit(500);
  return json({ reports: await serializeReports(rows) });
}

/** `PATCH /api/admin/reports/:id` — change a report's moderation status. */
export async function adminUpdateReport(
  request: Request,
  id: string,
): Promise<Response> {
  const guard = await requireAdmin(request);
  if (!guard.ok) return guard.response;

  const body = await readJson(request);
  const parsed = z.object({ status: statusSchema }).safeParse(body);
  if (!parsed.success) {
    return json({ error: "Invalid report status." }, 400);
  }

  const [updated] = await db
    .update(reports)
    .set({ status: parsed.data.status })
    .where(eq(reports.id, id))
    .returning();
  if (!updated) return json({ error: "Report not found." }, 404);

  const [serialized] = await serializeReports([updated]);
  return json({ report: serialized });
}

/** `DELETE /api/admin/reports/:id` — remove a report from the moderation queue. */
export async function adminDeleteReport(
  request: Request,
  id: string,
): Promise<Response> {
  const guard = await requireAdmin(request);
  if (!guard.ok) return guard.response;

  const [deleted] = await db
    .delete(reports)
    .where(eq(reports.id, id))
    .returning({ id: reports.id, images: reports.images });
  if (!deleted) return json({ error: "Report not found." }, 404);
  const keys = (deleted.images ?? []).map((image) => image.key);
  if (keys.length > 0) {
    await utapi.deleteFiles(keys).catch(() => undefined);
  }
  return json({ ok: true });
}
