import { sql } from "drizzle-orm";
import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

import type {
  BotTranslations,
  LorebookTranslations,
} from "../../src/lib/localization.js";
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
    /** Name bots and the chat call this persona; falls back to `name` when empty. */
    inChatName: text("in_chat_name").notNull().default(""),
    description: text("description").notNull().default(""),
    avatarUrl: text("avatar_url"),
    /** UploadThing file key, kept so the file can be cleaned up later. */
    avatarKey: text("avatar_key"),
    /** The persona used by default when a session does not pick one. */
    isDefault: integer("is_default", { mode: "boolean" }).notNull().default(false),
    /** Ordered lorebooks this persona adds to every session that uses it. */
    lorebookIds: text("lorebook_ids", { mode: "json" })
      .$type<string[]>()
      .notNull()
      .default([]),
    /** Hidden behaviour directives for how the persona is written in the prompt. */
    behavior: text("behavior", { mode: "json" })
      .$type<BehaviorRow>()
      .notNull()
      .default(sql`'{}'`),
    customInstruction: text("custom_instruction").notNull().default(""),
    createdAt: timestamp("created_at"),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [index("personas_userId_idx").on(table.userId)],
);

export type PersonaRow = typeof personas.$inferSelect;

/** Behavior settings used when no persona is selected (and copied to new personas). */
export const personaDefaults = sqliteTable("persona_defaults", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  behavior: text("behavior", { mode: "json" })
    .$type<BehaviorRow>()
    .notNull()
    .default(sql`'{}'`),
  customInstruction: text("custom_instruction").notNull().default(""),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .$onUpdate(() => /* @__PURE__ */ new Date())
    .notNull(),
});

export type PersonaDefaultsRow = typeof personaDefaults.$inferSelect;

/** A named rewrite style the reader can translate their own messages into. */
export const translators = sqliteTable(
  "translators",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    instructions: text("instructions").notNull().default(""),
    createdAt: timestamp("created_at"),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [index("translators_userId_idx").on(table.userId)],
);

export type TranslatorRow = typeof translators.$inferSelect;

/** API keys the reader supplies for their own AI providers. */
export const userSecrets = sqliteTable("user_secrets", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  deepseekKey: text("deepseek_key"),
  openrouterKey: text("openrouter_key"),
  updatedAt: timestamp("updated_at"),
});

export type UserSecretsRow = typeof userSecrets.$inferSelect;

/** Stripe webhook event IDs already processed (idempotency guard). */
export const stripeWebhookEvents = sqliteTable("stripe_webhook_events", {
  id: text("id").primaryKey(),
  type: text("type").notNull(),
  processedAt: timestamp("processed_at"),
});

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
    /** Legacy first linked lorebook; kept in sync with `lorebookIds`. */
    lorebookId: text("lorebook_id"),
    /** Ordered lorebooks this bot draws world knowledge from. */
    lorebookIds: text("lorebook_ids", { mode: "json" })
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'`),
    tags: text("tags", { mode: "json" })
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'`),
    /** Languages the bot is written in; each has its own greetings. */
    languages: text("languages", { mode: "json" })
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'`),
    /** Localized definition fields keyed by language. */
    translations: text("translations", { mode: "json" })
      .$type<BotTranslations>()
      .notNull()
      .default(sql`'{}'`),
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
    postHistoryInstruction: text("post_history_instruction")
      .notNull()
      .default(""),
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
    /** Localized lorebook metadata and entry fields keyed by language. */
    translations: text("translations", { mode: "json" })
      .$type<LorebookTranslations>()
      .notNull()
      .default(sql`'{}'`),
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

/** An uploaded image attached to a report for moderators. */
export interface ReportImage {
  url: string;
  key: string;
}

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
    /** Screenshots or other evidence attached by the reporter. */
    images: text("images", { mode: "json" })
      .$type<ReportImage[]>()
      .notNull()
      .default(sql`'[]'`),
    status: text("status").notNull().default("open"),
    createdAt: timestamp("created_at"),
  },
  (table) => [
    index("reports_reporterId_idx").on(table.reporterId),
    index("reports_targetUserId_idx").on(table.targetUserId),
  ],
);

export type ReportRow = typeof reports.$inferSelect;


/** A user's like (+1) or dislike (-1) on a bot or lorebook. */
export const reactions = sqliteTable(
  "reactions",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** "bot" or "lorebook". */
    targetType: text("target_type").notNull(),
    targetId: text("target_id").notNull(),
    /** +1 like, -1 dislike. */
    value: integer("value").notNull(),
    createdAt: timestamp("created_at"),
  },
  (table) => [
    primaryKey({
      columns: [table.userId, table.targetType, table.targetId],
    }),
    index("reactions_target_idx").on(table.targetType, table.targetId),
  ],
);

export type ReactionRow = typeof reactions.$inferSelect;

/** A user's saved bot or lorebook. */
export const favorites = sqliteTable(
  "favorites",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    targetType: text("target_type").notNull(),
    targetId: text("target_id").notNull(),
    createdAt: timestamp("created_at"),
  },
  (table) => [
    primaryKey({
      columns: [table.userId, table.targetType, table.targetId],
    }),
    index("favorites_target_idx").on(table.targetType, table.targetId),
  ],
);

export type FavoriteRow = typeof favorites.$inferSelect;

/** One user following another. */
export const follows = sqliteTable(
  "follows",
  {
    followerId: text("follower_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    followingId: text("following_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at"),
  },
  (table) => [
    primaryKey({ columns: [table.followerId, table.followingId] }),
    index("follows_following_idx").on(table.followingId),
  ],
);

export type FollowRow = typeof follows.$inferSelect;

/** One user blocking another. */
export const blocks = sqliteTable(
  "blocks",
  {
    blockerId: text("blocker_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    blockedId: text("blocked_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at"),
  },
  (table) => [
    primaryKey({ columns: [table.blockerId, table.blockedId] }),
    index("blocks_blocked_idx").on(table.blockedId),
  ],
);
export type BlockRow = typeof blocks.$inferSelect;

/** In-app notification for a user. */
export const notifications = sqliteTable("notifications", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  actorId: text("actor_id").references(() => user.id, {
    onDelete: "set null",
  }),
  type: text("type").notNull(),
  targetType: text("target_type").notNull(),
  targetId: text("target_id").notNull().default(""),
  targetName: text("target_name").notNull().default(""),
  commentId: text("comment_id"),
  preview: text("preview").notNull().default(""),
  createdAt: timestamp("created_at"),
  readAt: integer("read_at", { mode: "timestamp_ms" }),
}, (table) => [
  index("notifications_user_idx").on(table.userId, table.createdAt),
]);

export type NotificationRow = typeof notifications.$inferSelect;

/** Who wrote a chat message. */
export type ChatMessageRole = "user" | "assistant" | "system";

/** A file or image uploaded alongside a chat message. */
export interface ChatAttachment {
  url: string;
  name: string;
  /** MIME type, e.g. `image/webp` or `text/plain`. */
  type: string;
  size?: number;
  key?: string;
}

/**
 * A frozen copy of a bot taken when a session starts. A session reads from
 * this instead of the live row, so edits to the bot never leak into an
 * existing conversation until the user refreshes the snapshot.
 */
export interface BotSnapshot {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  inChatName: string;
  avatarUrl: string | null;
  description: string;
  scenario: string;
  greetings: GreetingsByLanguage;
  behavior: BehaviorRow;
  customInstruction: string;
  postHistoryInstruction?: string;
  systemPrompt: string;
  languages: string[];
  translations?: BotTranslations;
  tags: string[];
  nsfw: boolean;
  createdAt: number;
  updatedAt: number;
  /** When this snapshot was captured. */
  capturedAt: number;
}

/** A frozen copy of the lorebook the bot uses, stored on the session. */
export interface LorebookSnapshot {
  id: string;
  slug: string;
  name: string;
  summary: string;
  avatarUrl: string | null;
  languages: string[];
  translations?: LorebookTranslations;
  entries: LorebookEntryRow[];
  scanDepth: number;
  tokenBudget: number;
  recursive: boolean;
  createdAt: number;
  updatedAt: number;
  /** When this snapshot was captured. */
  capturedAt: number;
}

/**
 * Per-session definition overrides. Only fields the reader has changed away
 * from the bot snapshot are stored; clearing the overrides restores the
 * snapshot's original definitions.
 */
export interface BotDefinitionOverrides {
  inChatName?: string;
  description?: string;
  scenario?: string;
  behavior?: BehaviorRow;
  customInstruction?: string;
  postHistoryInstruction?: string;
}

/** Long-term memory summary for a session. */
export interface SessionMemory {
  /** Summary text folded into the prompt as long-term memory. */
  summary: string;
  /** Active-path message count when the summary was last saved. */
  messageCount: number;
  /** Last message id folded into the rolling summary by sawtooth pruning. */
  prunedThroughId?: string | null;
  updatedAt: number;
}

/** Per-session preferences (not part of the frozen bot definition). */
export interface SessionSettings {
  /** Optional display title used in session lists. */
  title?: string;
  /** Persona the reader speaks as in this session. */
  personaId?: string | null;
  /** Language whose greetings and opening branch this session uses. */
  language?: string;
  /** Catppuccin flavor override while this conversation is open. */
  theme?: "latte" | "frappe" | "macchiato" | "mocha";
  /** False opts out of automatic summaries while pruning (absence = enabled). */
  autoSummary?: boolean;
  /** Translator used by the composer's translate button in this session. */
  translatorId?: string | null;
}

/** One conversation between a user and a bot. */
export const chatSessions = sqliteTable(
  "chat_sessions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** Origin bot id; intentionally no FK so the session snapshot survives deletion. */
    botId: text("bot_id").notNull(),
    /** Session this one was branched from when the reader starts a new chat. */
    parentSessionId: text("parent_session_id"),
    /** Frozen bot/lorebook state for this session. */
    botSnapshot: text("bot_snapshot", { mode: "json" }).$type<BotSnapshot | null>(),
    /** Legacy first lorebook snapshot; readers fall back to it when needed. */
    lorebookSnapshot: text("lorebook_snapshot", { mode: "json" }).$type<LorebookSnapshot | null>(),
    /** Ordered lorebooks captured for this session. */
    lorebookSnapshots: text("lorebook_snapshots", { mode: "json" }).$type<LorebookSnapshot[] | null>(),
    /** Session-local definition overrides layered over the snapshot. */
    botOverrides: text("bot_overrides", { mode: "json" }).$type<BotDefinitionOverrides | null>(),
    /** Session-scoped memory summary. */
    memory: text("memory", { mode: "json" }).$type<SessionMemory | null>(),
    /** Session-level preferences. */
    settings: text("settings", { mode: "json" }).$type<SessionSettings | null>(),
    /** Message the conversation currently ends on; selects the active branch. */
    activeLeafId: text("active_leaf_id"),
    archivedAt: integer("archived_at", { mode: "timestamp_ms" }),
    createdAt: timestamp("created_at"),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [
    index("chat_sessions_user_bot_idx").on(table.userId, table.botId),
    index("chat_sessions_user_idx").on(table.userId, table.updatedAt),
    index("chat_sessions_bot_idx").on(table.botId),
  ],
);

export type ChatSessionRow = typeof chatSessions.$inferSelect;

/** One message inside a chat session; siblings sharing a parent are branches. */
export const chatMessages = sqliteTable(
  "chat_messages",
  {
    id: text("id").primaryKey(),
    sessionId: text("session_id")
      .notNull()
      .references(() => chatSessions.id, { onDelete: "cascade" }),
    /** Parent message in the conversation tree; null for greeting roots. */
    parentId: text("parent_id"),
    role: text("role").$type<ChatMessageRole>().notNull(),
    content: text("content").notNull(),
    /** Images and files attached to this message. */
    attachments: text("attachments", { mode: "json" }).$type<ChatAttachment[] | null>(),
    /** Pinned messages stay in the prompt as long-term memories. */
    pinned: integer("pinned", { mode: "boolean" }).notNull().default(false),
    createdAt: timestamp("created_at"),
  },
  (table) => [
    index("chat_messages_session_idx").on(table.sessionId, table.createdAt),
  ],
);

export type ChatMessageRow = typeof chatMessages.$inferSelect;

/** Account-level profile fields and browsing preferences. */
export const profilePreferences = sqliteTable("profile_preferences", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  bio: text("bio").notNull().default(""),
  followedTags: text("followed_tags", { mode: "json" })
    .$type<string[]>()
    .notNull()
    .default(sql`'[]'`),
  blockedTags: text("blocked_tags", { mode: "json" })
    .$type<string[]>()
    .notNull()
    .default(sql`'[]'`),
  defaultSort: text("default_sort").notNull().default("latest"),
  preferredLanguage: text("preferred_language").notNull().default(""),
  showNsfw: integer("show_nsfw", { mode: "boolean" }).notNull().default(true),
  updatedAt: timestamp("updated_at"),
});

export type ProfilePreferencesRow = typeof profilePreferences.$inferSelect;
