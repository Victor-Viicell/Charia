import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";

import { normalizeInkTier, type InkTierId } from "../src/lib/ink.js";
import { auth } from "./auth.js";
import { db } from "./db/drizzle.js";
import {
  bots,
  commentVotes,
  comments,
  lorebooks,
  user,
  type CommentRow,
} from "./db/schema.js";
import { json, readJson } from "./http.js";
import { createNotification } from "./notifications.js";

const targetTypeSchema = z.enum(["bot", "lorebook"]);

const targetSchema = z.object({
  targetType: targetTypeSchema,
  targetId: z.string().trim().min(1).max(200),
});

const createCommentSchema = targetSchema.extend({
  body: z
    .string()
    .trim()
    .min(1, "Write something first.")
    .max(2000, "Comments can be at most 2000 characters."),
  parentId: z.string().trim().min(1).nullish(),
});

const voteSchema = z.object({
  value: z.union([z.literal(-1), z.literal(0), z.literal(1)]),
});

/** A comment as the client renders it, with author, counts and viewer vote. */
export interface CommentView {
  id: string;
  parentId: string | null;
  body: string;
  createdAt: number;
  updatedAt: number;
  edited: boolean;
  author: {
    id: string;
    name: string;
    username: string;
    avatarUrl: string | null;
    plan: InkTierId;
  };
  likes: number;
  dislikes: number;
  score: number;
  myVote: -1 | 0 | 1;
  /** True when the comment belongs to the signed-in viewer. */
  mine: boolean;
}

async function currentUserId(request: Request): Promise<string | null> {
  const session = await auth.api.getSession({ headers: request.headers });
  return session?.user?.id ?? null;
}

function toMillis(value: Date | number | string | null): number {
  if (value === null) return Date.now();
  if (typeof value === "number") return value;
  if (value instanceof Date) return value.getTime();
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? Date.now() : parsed;
}

interface VoteSummary {
  likes: number;
  dislikes: number;
  myVote: -1 | 0 | 1;
}

async function voteSummaries(
  commentIds: string[],
  viewerId: string | null,
): Promise<Map<string, VoteSummary>> {
  const summary = new Map<string, VoteSummary>();
  for (const id of commentIds) {
    summary.set(id, { likes: 0, dislikes: 0, myVote: 0 });
  }
  if (commentIds.length === 0) return summary;

  const rows = await db
    .select()
    .from(commentVotes)
    .where(inArray(commentVotes.commentId, commentIds));

  for (const row of rows) {
    const entry = summary.get(row.commentId);
    if (!entry) continue;
    if (row.value > 0) entry.likes += 1;
    else if (row.value < 0) entry.dislikes += 1;
    if (viewerId && row.userId === viewerId) {
      entry.myVote = row.value > 0 ? 1 : -1;
    }
  }
  return summary;
}

async function selectCommentViews(
  rows: CommentRow[],
  viewerId: string | null,
): Promise<CommentView[]> {
  if (rows.length === 0) return [];

  const authorIds = [...new Set(rows.map((row) => row.userId))];
  const authors = await db
    .select({
      id: user.id,
      name: user.name,
      username: user.username,
      image: user.image,
      plan: user.plan,
    })
    .from(user)
    .where(inArray(user.id, authorIds));
  const authorById = new Map(authors.map((author) => [author.id, author]));

  const votes = await voteSummaries(
    rows.map((row) => row.id),
    viewerId,
  );

  return rows.map((row) => {
    const author = authorById.get(row.userId);
    const vote = votes.get(row.id) ?? { likes: 0, dislikes: 0, myVote: 0 };
    const createdAt = toMillis(row.createdAt);
    const handle = author?.username?.trim() || author?.name?.trim() || "unknown";
    return {
      id: row.id,
      parentId: row.parentId,
      body: row.content,
      createdAt,
      updatedAt: createdAt,
      edited: false,
      author: {
        id: row.userId,
        name: author?.name ?? "Unknown",
        username: handle,
        avatarUrl: author?.image ?? null,
        plan: normalizeInkTier(author?.plan),
      },
      likes: vote.likes,
      dislikes: vote.dislikes,
      score: vote.likes - vote.dislikes,
      myVote: vote.myVote,
      mine: viewerId !== null && row.userId === viewerId,
    };
  });
}

/** `GET /api/comments?targetType=bot&targetId=<slug>` — every comment on a target. */
export async function listComments(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const parsed = targetSchema.safeParse({
    targetType: url.searchParams.get("targetType") ?? undefined,
    targetId: url.searchParams.get("targetId") ?? undefined,
  });
  if (!parsed.success) {
    return json({ error: "Missing or invalid comment target." }, 400);
  }

  const viewerId = await currentUserId(request);
  const rows = await db
    .select()
    .from(comments)
    .where(
      and(
        eq(comments.targetType, parsed.data.targetType),
        eq(comments.targetId, parsed.data.targetId),
      ),
    )
    .orderBy(asc(comments.createdAt));

  const views = await selectCommentViews(rows, viewerId);
  return json({ comments: views });
}

/**
 * `POST /api/comments` — add a comment, or a reply to an existing one.
 * Replies to replies are attached to the same root thread so the list stays
 * two levels deep.
 */
export async function createComment(request: Request): Promise<Response> {
  const userId = await currentUserId(request);
  if (!userId) {
    return json({ error: "Sign in to join the conversation." }, 401);
  }

  const parsed = createCommentSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return json(
      {
        error: parsed.error.issues[0]?.message ?? "Invalid comment.",
        issues: parsed.error.issues,
      },
      400,
    );
  }

  let parentId: string | null = null;
  let parentUserId: string | null = null;
  if (parsed.data.parentId) {
    const [parent] = await db
      .select({
        id: comments.id,
        parentId: comments.parentId,
        userId: comments.userId,
      })
      .from(comments)
      .where(
        and(
          eq(comments.id, parsed.data.parentId),
          eq(comments.targetType, parsed.data.targetType),
          eq(comments.targetId, parsed.data.targetId),
        ),
      )
      .limit(1);
    if (!parent) {
      return json({ error: "The comment you replied to no longer exists." }, 404);
    }
    parentId = parent.parentId ?? parent.id;
    parentUserId = parent.userId;
  }

  const now = new Date();
  const row: CommentRow = {
    id: crypto.randomUUID(),
    targetType: parsed.data.targetType,
    targetId: parsed.data.targetId,
    userId,
    parentId,
    content: parsed.data.body,
    createdAt: now,
  };

  try {
    await db.insert(comments).values(row);
  } catch {
    return json({ error: "Could not post the comment. Please try again." }, 500);
  }

  // Notify the target's owner (and the parent comment's author on replies).
  const preview = parsed.data.body.slice(0, 140);
  try {
    let ownerId: string | null = null;
    let targetName = parsed.data.targetId;
    if (parsed.data.targetType === "bot") {
      const [bot] = await db
        .select({ ownerId: bots.ownerId, name: bots.name })
        .from(bots)
        .where(eq(bots.slug, parsed.data.targetId))
        .limit(1);
      if (bot) {
        ownerId = bot.ownerId;
        targetName = bot.name;
      }
    } else {
      const [book] = await db
        .select({ ownerId: lorebooks.ownerId, name: lorebooks.name })
        .from(lorebooks)
        .where(eq(lorebooks.slug, parsed.data.targetId))
        .limit(1);
      if (book) {
        ownerId = book.ownerId;
        targetName = book.name;
      }
    }
    if (ownerId) {
      await createNotification({
        userId: ownerId,
        actorId: userId,
        type: parentId ? "reply" : "comment",
        targetType: parsed.data.targetType,
        targetId: parsed.data.targetId,
        targetName,
        commentId: row.id,
        preview,
      });
    }
    if (parentUserId && parentUserId !== ownerId) {
      await createNotification({
        userId: parentUserId,
        actorId: userId,
        type: "reply",
        targetType: parsed.data.targetType,
        targetId: parsed.data.targetId,
        targetName,
        commentId: row.id,
        preview,
      });
    }
  } catch {
    // Best-effort notifications only.
  }

  const [view] = await selectCommentViews([row], userId);
  return json({ comment: view }, 201);
}

/** `POST /api/comments/:id/vote` — like (+1), dislike (-1) or clear (0). */
export async function voteComment(
  request: Request,
  id: string,
): Promise<Response> {
  const userId = await currentUserId(request);
  if (!userId) {
    return json({ error: "Sign in to vote on comments." }, 401);
  }

  const parsed = voteSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return json({ error: "Vote must be 1, -1 or 0." }, 400);
  }

  const [comment] = await db
    .select({ id: comments.id })
    .from(comments)
    .where(eq(comments.id, id))
    .limit(1);
  if (!comment) {
    return json({ error: "Comment not found." }, 404);
  }

  if (parsed.data.value === 0) {
    await db
      .delete(commentVotes)
      .where(
        and(eq(commentVotes.commentId, id), eq(commentVotes.userId, userId)),
      );
  } else {
    await db
      .insert(commentVotes)
      .values({
        id: crypto.randomUUID(),
        commentId: id,
        userId,
        value: parsed.data.value,
        createdAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [commentVotes.commentId, commentVotes.userId],
        set: { value: parsed.data.value },
      });
  }

  const counts = await db
    .select({
      likes: sql<number>`coalesce(sum(case when ${commentVotes.value} = 1 then 1 else 0 end), 0)`.mapWith(
        Number,
      ),
      dislikes:
        sql<number>`coalesce(sum(case when ${commentVotes.value} = -1 then 1 else 0 end), 0)`.mapWith(
          Number,
        ),
    })
    .from(commentVotes)
    .where(eq(commentVotes.commentId, id));

  const likes = counts[0]?.likes ?? 0;
  const dislikes = counts[0]?.dislikes ?? 0;
  return json({
    likes,
    dislikes,
    score: likes - dislikes,
    myVote: parsed.data.value,
  });
}

/** `DELETE /api/comments/:id` — remove one of the caller's comments and its replies. */
export async function deleteComment(
  request: Request,
  id: string,
): Promise<Response> {
  const userId = await currentUserId(request);
  if (!userId) {
    return json({ error: "Sign in to delete comments." }, 401);
  }

  const [owned] = await db
    .select({ id: comments.id })
    .from(comments)
    .where(and(eq(comments.id, id), eq(comments.userId, userId)))
    .limit(1);
  if (!owned) {
    return json({ error: "Comment not found." }, 404);
  }

  const replies = await db
    .select({ id: comments.id })
    .from(comments)
    .where(eq(comments.parentId, id));
  const ids = [id, ...replies.map((reply) => reply.id)];

  await db.delete(commentVotes).where(inArray(commentVotes.commentId, ids));
  await db.delete(comments).where(inArray(comments.id, ids));

  return json({ ok: true });
}
