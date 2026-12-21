import { sql } from "drizzle-orm";
import {
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

import { user } from "./auth-schema.js";

// Re-export the Better Auth tables so `drizzle-kit` sees the whole schema from
// one entry point (`drizzle.config.ts` points here).
export * from "./auth-schema.js";

/** One opening message stored with a bot. */
export interface GreetingRow {
  text: string;
  label: string;
}

/** A language's greeting variations and which one opens first. */
export interface LanguageGreetings {
  greetings: GreetingRow[];
  default: number;
}

/** Greetings keyed by language, e.g. `{ English: {...}, Spanish: {...} }`. */
export type GreetingsByLanguage = Record<string, LanguageGreetings>;

/** Hidden behaviour directives preserved alongside the composed prompt. */
export type BehaviorRow = Record<string, string>;

const timestamp = (column: string) =>
  integer(column, { mode: "timestamp_ms" })
    .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
    .notNull();

/** A saved identity the reader can use when chatting with bots. */
export const personas = sqliteTable(
  "personas",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    createdAt: timestamp("created_at"),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [index("personas_userId_idx").on(table.userId)],
);

export type PersonaRow = typeof personas.$inferSelect;

/** A user-authored roleplay bot. */
export const bots = sqliteTable(
  "bots",
  {
    id: text("id").primaryKey(),
    slug: text("slug").notNull().unique(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    tagline: text("tagline").notNull().default(""),
    creatorNote: text("creator_note").notNull().default(""),
    inChatName: text("in_chat_name").notNull().default(""),
    avatarUrl: text("avatar_url"),
    /** UploadThing file key, kept so the file can be cleaned up later. */
    avatarKey: text("avatar_key"),
    tags: text("tags", { mode: "json" })
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'`),
    /** Languages the bot is written in; each has its own greetings. */
    languages: text("languages", { mode: "json" })
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'`),
    visibility: text("visibility").notNull().default("public"),
    anonymous: integer("anonymous", { mode: "boolean" })
      .notNull()
      .default(false),
    nsfw: integer("nsfw", { mode: "boolean" }).notNull().default(false),
    description: text("description").notNull(),
    scenario: text("scenario").notNull().default(""),
    greetings: text("greetings", { mode: "json" })
      .$type<GreetingsByLanguage>()
      .notNull()
      .default(sql`'[]'`),
    /**
     * Legacy column: per-language defaults now live inside `greetings`. Kept so
     * the additive `languages` migration stays non-destructive; can be dropped
     * in a later migration.
     */
    defaultGreeting: integer("default_greeting").notNull().default(0),
    behavior: text("behavior", { mode: "json" })
      .$type<BehaviorRow>()
      .notNull()
      .default(sql`'{}'`),
    customInstruction: text("custom_instruction").notNull().default(""),
    systemPrompt: text("system_prompt").notNull().default(""),
    createdAt: timestamp("created_at"),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [
    index("bots_ownerId_idx").on(table.ownerId),
    index("bots_visibility_idx").on(table.visibility),
  ],
);

/** A single stored lorebook entry. */
export interface LorebookEntryRow {
  title: string;
  keywords: string[];
  secondaryKeywords: string[];
  content: string;
  enabled: boolean;
  insertionOrder: number;
  caseSensitive: boolean;
  priority: number;
  selective: boolean;
  selectiveLogic: "and" | "not";
  constant: boolean;
  probability: number;
}

/** A user-authored lorebook (world / knowledge base). */
export const lorebooks = sqliteTable(
  "lorebooks",
  {
    id: text("id").primaryKey(),
    slug: text("slug").notNull().unique(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    summary: text("summary").notNull().default(""),
    creatorNote: text("creator_note").notNull().default(""),
    avatarUrl: text("avatar_url"),
    /** UploadThing file key, kept so the file can be cleaned up later. */
    avatarKey: text("avatar_key"),
    /** Legacy single-blob body; replaced by `entries` but kept non-destructive. */
    body: text("body").notNull(),
    tags: text("tags", { mode: "json" })
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'`),
    languages: text("languages", { mode: "json" })
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'`),
    visibility: text("visibility").notNull().default("public"),
    anonymous: integer("anonymous", { mode: "boolean" })
      .notNull()
      .default(false),
    nsfw: integer("nsfw", { mode: "boolean" }).notNull().default(false),
    /** How many recent messages are scanned for keywords. */
    scanDepth: integer("scan_depth").notNull().default(2),
    /** Maximum tokens the lorebook may contribute to a prompt. */
    tokenBudget: integer("token_budget").notNull().default(512),
    /** Whether inserted entries are themselves scanned for more keys. */
    recursive: integer("recursive", { mode: "boolean" })
      .notNull()
      .default(false),
    entries: text("entries", { mode: "json" })
      .$type<LorebookEntryRow[]>()
      .notNull()
      .default(sql`'[]'`),
    createdAt: timestamp("created_at"),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [
    index("lorebooks_ownerId_idx").on(table.ownerId),
    index("lorebooks_visibility_idx").on(table.visibility),
  ],
);

export type BotRow = typeof bots.$inferSelect;
export type LorebookRow = typeof lorebooks.$inferSelect;

/** What a comment is attached to: a bot or a lorebook, keyed by slug. */
export type CommentTargetType = "bot" | "lorebook";

/** A comment on a bot or lorebook. Replies point at their root thread via `parentId`. */
export const comments = sqliteTable(
  "comments",
  {
    id: text("id").primaryKey(),
    targetType: text("target_type").notNull(),
    targetId: text("target_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** Root comment this replies to; null for top-level comments. */
    parentId: text("parent_id"),
    content: text("content").notNull(),
    createdAt: timestamp("created_at"),
  },
  (table) => [
    index("comments_target_idx").on(table.targetType, table.targetId),
    index("comments_parentId_idx").on(table.parentId),
    index("comments_userId_idx").on(table.userId),
  ],
);

export type CommentRow = typeof comments.$inferSelect;

/** One signed-in user's like (+1) or dislike (-1) on a comment. */
export const commentVotes = sqliteTable(
  "comment_votes",
  {
    id: text("id").primaryKey(),
    commentId: text("comment_id")
      .notNull()
      .references(() => comments.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** +1 for a like, -1 for a dislike. */
    value: integer("value").notNull(),
    createdAt: timestamp("created_at"),
  },
  (table) => [
    uniqueIndex("comment_votes_comment_user_idx").on(
      table.commentId,
      table.userId,
    ),
    index("comment_votes_commentId_idx").on(table.commentId),
  ],
);

export type CommentVoteRow = typeof commentVotes.$inferSelect;

/** What kind of thing a report is about. */
export type ReportTargetType = "bot" | "lorebook" | "user" | "tag" | "comment";

/** A user-submitted moderation report. Mirrors the existing `reports` table. */
export const reports = sqliteTable(
  "reports",
  {
    id: text("id").primaryKey(),
    reporterId: text("reporter_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** Owner of the reported target; falls back to the reporter for ownerless targets. */
    targetUserId: text("target_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    targetType: text("target_type").notNull().default("user"),
    targetId: text("target_id"),
    reason: text("reason").notNull(),
    details: text("details").notNull().default(""),
    status: text("status").notNull().default("open"),
    createdAt: timestamp("created_at"),
  },
  (table) => [
    index("reports_reporterId_idx").on(table.reporterId),
    index("reports_targetUserId_idx").on(table.targetUserId),
  ],
);

export type ReportRow = typeof reports.$inferSelect;
