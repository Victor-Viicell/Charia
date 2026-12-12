import { sql } from "drizzle-orm";
import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

import { user } from "./auth-schema";

// Re-export the Better Auth tables so `drizzle-kit` sees the whole schema from
// one entry point (`drizzle.config.ts` points here).
export * from "./auth-schema";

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
    body: text("body").notNull(),
    tags: text("tags", { mode: "json" })
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'`),
    visibility: text("visibility").notNull().default("public"),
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
