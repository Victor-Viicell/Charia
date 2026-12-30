import { and, desc, eq, isNull } from "drizzle-orm";

import { normalizeInkTier, type InkTierId } from "../src/lib/ink.js";
import { auth } from "./auth.js";
import { db } from "./db/drizzle.js";
import { notifications, user } from "./db/schema.js";
import { json } from "./http.js";

async function currentUserId(request: Request): Promise<string | null> {
  const session = await auth.api.getSession({ headers: request.headers });
  return session?.user?.id ?? null;
}

export interface CreateNotificationInput {
  userId: string;
  actorId?: string | null;
  type: string;
  targetType: string;
  targetId?: string;
  targetName?: string;
  commentId?: string | null;
  preview?: string;
}

/** Insert a notification; failures are swallowed so they never break the action. */
export async function createNotification(
  input: CreateNotificationInput,
): Promise<void> {
  if (input.actorId && input.actorId === input.userId) return;
  try {
    await db.insert(notifications).values({
      id: crypto.randomUUID(),
      userId: input.userId,
      actorId: input.actorId ?? null,
      type: input.type,
      targetType: input.targetType,
      targetId: input.targetId ?? "",
      targetName: input.targetName ?? "",
      commentId: input.commentId ?? null,
      preview: input.preview ?? "",
      createdAt: new Date(),
      readAt: null,
    });
  } catch {
    // Notifications are best-effort; the underlying action still succeeded.
  }
}

/** `GET /api/notifications` — the signed-in user's notifications. */
export async function listNotifications(request: Request): Promise<Response> {
  const userId = await currentUserId(request);
  if (!userId) return json({ error: "Sign in to view notifications." }, 401);

  const rows = await db
    .select({
      id: notifications.id,
      type: notifications.type,
      targetType: notifications.targetType,
      targetId: notifications.targetId,
      targetName: notifications.targetName,
      commentId: notifications.commentId,
      preview: notifications.preview,
      createdAt: notifications.createdAt,
      readAt: notifications.readAt,
      actorId: notifications.actorId,
      actorUsername: user.username,
      actorName: user.name,
      actorImage: user.image,
      actorPlan: user.plan,
    })
    .from(notifications)
    .leftJoin(user, eq(notifications.actorId, user.id))
    .where(eq(notifications.userId, userId))
    .orderBy(desc(notifications.createdAt))
    .limit(100);

  const items = rows.map((row) => ({
    id: row.id,
    type: row.type,
    targetType: row.targetType,
    targetId: row.targetId,
    targetName: row.targetName,
    commentId: row.commentId,
    preview: row.preview,
    createdAt: row.createdAt.getTime(),
    readAt: row.readAt ? row.readAt.getTime() : null,
    unread: row.readAt === null,
    actor:
      row.actorId && row.actorUsername
        ? {
            id: row.actorId,
            username: row.actorUsername,
            displayName: row.actorName ?? row.actorUsername,
            avatarUrl: row.actorImage ?? null,
            plan: normalizeInkTier(row.actorPlan),
          }
        : null,
  }));

  return json({
    notifications: items,
    unreadCount: items.filter((item) => item.unread).length,
  });
}

/** `GET /api/notifications/unread-count` — lightweight badge count. */
export async function unreadNotificationCount(
  request: Request,
): Promise<Response> {
  const userId = await currentUserId(request);
  if (!userId) return json({ unreadCount: 0 });
  const rows = await db
    .select({ id: notifications.id })
    .from(notifications)
    .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)));
  return json({ unreadCount: rows.length });
}

/** `POST /api/notifications/read-all` */
export async function markAllNotificationsRead(
  request: Request,
): Promise<Response> {
  const userId = await currentUserId(request);
  if (!userId) return json({ error: "Sign in first." }, 401);
  await db
    .update(notifications)
    .set({ readAt: new Date() })
    .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)));
  return json({ ok: true });
}

/** `POST /api/notifications/:id/read` */
export async function markNotificationRead(
  request: Request,
  id: string,
): Promise<Response> {
  const userId = await currentUserId(request);
  if (!userId) return json({ error: "Sign in first." }, 401);
  await db
    .update(notifications)
    .set({ readAt: new Date() })
    .where(and(eq(notifications.id, id), eq(notifications.userId, userId)));
  return json({ ok: true });
}

/** `DELETE /api/notifications/:id` */
export async function deleteNotification(
  request: Request,
  id: string,
): Promise<Response> {
  const userId = await currentUserId(request);
  if (!userId) return json({ error: "Sign in first." }, 401);
  await db
    .delete(notifications)
    .where(and(eq(notifications.id, id), eq(notifications.userId, userId)));
  return json({ ok: true });
}
