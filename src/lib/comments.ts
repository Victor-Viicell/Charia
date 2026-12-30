/**
 * Browser-side client for the comments API (`/api/comments`).
 * Runs same-origin in production and through the Vite proxy in development;
 * `VITE_API_URL` can point at a split origin (the Tauri shell) when needed.
 */
const API_BASE = import.meta.env.VITE_API_URL ?? "";

import type { InkTierId } from "./ink";

export type CommentTargetType = "bot" | "lorebook";

export interface CommentAuthor {
  id: string;
  name: string;
  username: string;
  avatarUrl: string | null;
  plan: InkTierId;
}

export interface CommentItem {
  id: string;
  parentId: string | null;
  body: string;
  createdAt: number;
  updatedAt: number;
  edited: boolean;
  author: CommentAuthor;
  likes: number;
  dislikes: number;
  score: number;
  myVote: -1 | 0 | 1;
  /** True when the comment belongs to the signed-in viewer. */
  mine: boolean;
}

async function parse<T>(response: Response): Promise<T> {
  const data = (await response.json().catch(() => null)) as
    | (T & { error?: string })
    | null;
  if (!response.ok) {
    throw new Error(data?.error ?? "Something went wrong. Please try again.");
  }
  return data as T;
}

/** Every comment and reply on a bot or lorebook, oldest first. */
export async function fetchComments(
  targetType: CommentTargetType,
  targetId: string,
): Promise<CommentItem[]> {
  const params = new URLSearchParams({ targetType, targetId });
  const response = await fetch(`${API_BASE}/api/comments?${params.toString()}`, {
    credentials: "include",
  });
  const data = await parse<{ comments: CommentItem[] }>(response);
  return data.comments;
}

/** Post a comment, or a reply when `parentId` is given. */
export async function postComment(input: {
  targetType: CommentTargetType;
  targetId: string;
  body: string;
  parentId?: string | null;
}): Promise<CommentItem> {
  const response = await fetch(`${API_BASE}/api/comments`, {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
  const data = await parse<{ comment: CommentItem }>(response);
  return data.comment;
}

/** Like (+1), dislike (-1) or clear (0) the viewer's vote on a comment. */
export async function voteComment(
  commentId: string,
  value: -1 | 0 | 1,
): Promise<{ likes: number; dislikes: number; score: number; myVote: -1 | 0 | 1 }> {
  const response = await fetch(
    `${API_BASE}/api/comments/${encodeURIComponent(commentId)}/vote`,
    {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ value }),
    },
  );
  return parse(response);
}

/** Delete one of the viewer's comments (its replies go with it). */
export async function deleteComment(commentId: string): Promise<void> {
  const response = await fetch(
    `${API_BASE}/api/comments/${encodeURIComponent(commentId)}`,
    { method: "DELETE", credentials: "include" },
  );
  await parse(response);
}
