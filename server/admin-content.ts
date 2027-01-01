import { eq } from "drizzle-orm";

import { requireAdmin } from "./admin.js";
import { db } from "./db/drizzle.js";
import { bots, lorebooks } from "./db/schema.js";
import { json } from "./http.js";
import { utapi } from "./uploadthing.js";

/** `DELETE /api/admin/bots/:slug` — remove any bot and its avatar upload. */
export async function adminDeleteBot(
  request: Request,
  slug: string,
): Promise<Response> {
  const guard = await requireAdmin(request);
  if (!guard.ok) return guard.response;

  const [existing] = await db
    .select({ id: bots.id, avatarKey: bots.avatarKey })
    .from(bots)
    .where(eq(bots.slug, slug))
    .limit(1);
  if (!existing) return json({ error: "Bot not found." }, 404);

  await db.delete(bots).where(eq(bots.id, existing.id));
  if (existing.avatarKey) {
    await utapi.deleteFiles(existing.avatarKey).catch(() => undefined);
  }
  return json({ ok: true });
}

/** `DELETE /api/admin/lorebooks/:slug` — remove any lorebook and its upload. */
export async function adminDeleteLorebook(
  request: Request,
  slug: string,
): Promise<Response> {
  const guard = await requireAdmin(request);
  if (!guard.ok) return guard.response;

  const [existing] = await db
    .select({ id: lorebooks.id, avatarKey: lorebooks.avatarKey })
    .from(lorebooks)
    .where(eq(lorebooks.slug, slug))
    .limit(1);
  if (!existing) return json({ error: "Lorebook not found." }, 404);

  await db.delete(lorebooks).where(eq(lorebooks.id, existing.id));
  if (existing.avatarKey) {
    await utapi.deleteFiles(existing.avatarKey).catch(() => undefined);
  }
  return json({ ok: true });
}
