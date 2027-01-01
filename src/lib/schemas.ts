import { z } from "zod";

import { behaviorSchema } from "./behavior.js";

/** Local environment variables, validated once when the Supabase client boots. */
export const envSchema = z.object({
  VITE_SUPABASE_URL: z.url(),
  VITE_SUPABASE_PUBLISHABLE_KEY: z.string().min(1),
});

/** Subscription plans a user can be on (the Ink Well tiers). */
export const planSchema = z.enum(["free", "starter", "pro", "ultra"]);
export type Plan = z.infer<typeof planSchema>;

/** How a paid plan is billed. Weekly plans use a scaled-down Ink Well. */
export const billingPeriodSchema = z.enum(["monthly", "weekly"]);
export type BillingPeriod = z.infer<typeof billingPeriodSchema>;

/** A signed-in user as persisted in local storage. */
export const authUserSchema = z.object({
  username: z.string().min(1).trim().toLowerCase(),
  /** False while `username` is only the email-derived fallback. */
  hasUsername: z.boolean(),
  displayName: z.string().min(1).trim(),
  email: z.string().trim().toLowerCase(),
  plan: planSchema,
  billingPeriod: billingPeriodSchema,
  /** True when the paid plan is scheduled to end at the period boundary. */
  cancelAtPeriodEnd: z.boolean().default(false),
  /** ISO timestamp of the current billing period end, when subscribed. */
  planPeriodEnd: z.iso.datetime().nullable().default(null),
  /** Scheduled downgrade that takes effect at the end of the period. */
  pendingPlan: z.enum(["starter", "pro", "ultra"]).nullable().default(null),
  pendingBillingPeriod: billingPeriodSchema.nullable().default(null),
  pendingPlanEffectiveAt: z.iso.datetime().nullable().default(null),
  joinedAt: z.iso.datetime(),
  avatarUrl: z.string().nullable(),
});
export type AuthUser = z.infer<typeof authUserSchema>;

/** Who can see a piece of content once it is published. */
export const visibilitySchema = z.enum([
  "public",
  "unlisted",
  "private",
]);
export type Visibility = z.infer<typeof visibilitySchema>;

const tagListSchema = z.array(z.string().trim().min(1));

/** A single opening message, optionally labelled for the in-chat switcher. */
export const greetingSchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, "Write the greeting message.")
    .max(6000, "Keep each greeting under 6000 characters."),
  label: z.string().trim().max(30, "Keep the label under 30 characters."),
});
export type Greeting = z.infer<typeof greetingSchema>;

/** The ordered list of greetings a bot can start a chat with. */
export const greetingsSchema = z
  .array(greetingSchema)
  .min(1, "Write at least one greeting.");

/** A language's greeting variations and which one opens first. */
export const languageGreetingsSchema = z.object({
  greetings: greetingsSchema,
  /** Index into `greetings` of the one shown first for this language. */
  default: z.number().int().min(0),
});
export type LanguageGreetings = z.infer<typeof languageGreetingsSchema>;

/** Greetings keyed by language, e.g. `{ English: {...}, Spanish: {...} }`. */
export const greetingsByLanguageSchema = z.record(
  z.string().trim().min(1),
  languageGreetingsSchema,
);
export type GreetingsByLanguage = z.infer<typeof greetingsByLanguageSchema>;

/** Everything the bot creation form submits. */
export const botFormSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Give your bot a name.")
      .max(80, "Keep the name under 80 characters."),
    tagline: z
      .string()
      .trim()
      .max(120, "Keep the tagline under 120 characters."),
    creatorNote: z
      .string()
      .trim()
      .max(4000, "Keep the note under 4000 characters."),
    inChatName: z.string().trim().max(80, "Keep the name under 80 characters."),
    tags: tagListSchema,
    /** Languages the bot is written in; each gets its own greeting set. */
    languages: z
      .array(z.string().trim().min(1))
      .min(1, "Add at least one language.")
      .max(10, "Use up to 10 languages."),
    visibility: visibilitySchema,
    anonymous: z.boolean(),
    nsfw: z.boolean(),
    description: z.string().trim().min(1, "Describe your bot."),
    scenario: z.string().trim(),
    greetings: greetingsByLanguageSchema,
    /** Hidden behaviour directives folded into the system prompt. */
    behavior: behaviorSchema,
    /** Extra instructions appended to the system prompt. */
    customInstruction: z
      .string()
      .trim()
      .max(6000, "Keep the custom instruction under 6000 characters."),
    /** Instructions placed after the chat history (SillyTavern's jailbreak slot). */
    postHistoryInstruction: z
      .string()
      .trim()
      .max(4000, "Keep the post-history instruction under 4000 characters.")
      .default(""),
    /** Legacy single lorebook link, kept for older bot files. */
    lorebookId: z.string().trim().max(200).nullable().optional(),
    /** Lorebooks linked to this bot, in insertion order. */
    lorebookIds: z
      .array(z.string().trim().min(1).max(200))
      .max(20)
      .optional(),
  })
  .superRefine((value, ctx) => {
    for (const language of value.languages) {
      const entry = value.greetings[language];
      if (!entry) {
        ctx.addIssue({
          code: "custom",
          path: ["greetings"],
          message: `Write a greeting for ${language}.`,
        });
        continue;
      }
      if (entry.default >= entry.greetings.length) {
        ctx.addIssue({
          code: "custom",
          path: ["greetings"],
          message: `Choose a default greeting for ${language}.`,
        });
      }
    }
  });
export type BotFormValues = z.infer<typeof botFormSchema>;

/** How secondary keywords combine when an entry is selective. */
export const selectiveLogicSchema = z.enum(["and", "not"]);
export type SelectiveLogic = z.infer<typeof selectiveLogicSchema>;

/** A single lorebook entry: a titled chunk of world knowledge. */
export const lorebookEntrySchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Give the entry a name.")
    .max(120, "Keep the name under 120 characters."),
  /** Primary trigger words; the entry is pulled in when they appear. */
  keywords: z
    .array(z.string().trim().min(1))
    .max(50, "Use up to 50 keywords per entry."),
  /** Keys that must also match (or must not, depending on logic). */
  secondaryKeywords: z
    .array(z.string().trim().min(1))
    .max(50, "Use up to 50 secondary keywords per entry."),
  content: z
    .string()
    .trim()
    .min(1, "Write the entry's content.")
    .max(8000, "Keep each entry under 8000 characters."),
  /** Whether the entry can be inserted at all. */
  enabled: z.boolean(),
  /** Lower values are inserted higher when several entries match. */
  insertionOrder: z.number().int().min(0).max(1000),
  /** Whether keywords are matched case-sensitively. */
  caseSensitive: z.boolean(),
  /** Lower priority entries are discarded first when the budget runs out. */
  priority: z.number().int().min(0).max(1000),
  /** Require secondary keywords in addition to the primary ones. */
  selective: z.boolean(),
  /** How secondary keywords combine when `selective` is on. */
  selectiveLogic: selectiveLogicSchema,
  /** Always trigger the entry, regardless of keywords. */
  constant: z.boolean(),
  /** Percent chance the entry activates when triggered. */
  probability: z.number().int().min(0).max(100),
});
export type LorebookEntry = z.infer<typeof lorebookEntrySchema>;

/** Lorebook-wide retrieval settings. */
export const lorebookSettingsSchema = z.object({
  /** How many recent messages are scanned for keywords. */
  scanDepth: z.number().int().min(0).max(100),
  /** Maximum tokens the lorebook may contribute to a prompt. */
  tokenBudget: z.number().int().min(1).max(100_000),
  /** Whether inserted entries are themselves scanned for more keys. */
  recursive: z.boolean(),
});
export type LorebookSettings = z.infer<typeof lorebookSettingsSchema>;

export const DEFAULT_LOREBOOK_SETTINGS: LorebookSettings = {
  scanDepth: 2,
  tokenBudget: 512,
  recursive: false,
};

/** Everything the lorebook creation form submits. */
export const lorebookFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Give your lorebook a name.")
    .max(80, "Keep the name under 80 characters."),
  /** Short pitch shown on cards. */
  summary: z.string().trim().max(200, "Keep the summary under 200 characters."),
  creatorNote: z
    .string()
    .trim()
    .max(1000, "Keep the note under 1000 characters."),
  tags: tagListSchema,
  languages: z
    .array(z.string().trim().min(1))
    .min(1, "Add at least one language.")
    .max(10, "Use up to 10 languages."),
  visibility: visibilitySchema,
  anonymous: z.boolean(),
  nsfw: z.boolean(),
  settings: lorebookSettingsSchema,
  entries: z
    .array(lorebookEntrySchema)
    .min(1, "Add at least one entry."),
});
export type LorebookFormValues = z.infer<typeof lorebookFormSchema>;

/** Handle rules shared by the profile form and the availability check. */
export const usernameSchema = z
  .string()
  .trim()
  .min(3, "Use at least 3 characters.")
  .max(30, "Keep the username under 30 characters.")
  .regex(
    /^[a-zA-Z0-9_.]+$/,
    "Use letters, numbers, underscores, and dots.",
  );

/** An identity the reader can use when chatting with bots. */
export const personaLinkedLorebookSchema = z.object({
  id: z.string().min(1),
  slug: z.string(),
  name: z.string(),
  avatarUrl: z.string().nullable().optional(),
  entryCount: z.number().optional(),
  nsfw: z.boolean().optional(),
});

export const personaSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1),
  /** Name bots and the chat call this persona; falls back to `name`. */
  inChatName: z.string().trim().max(60).optional().default(""),
  description: z.string(),
  avatarUrl: z.string().nullable().optional(),
  isDefault: z.boolean().optional(),
  lorebookIds: z.array(z.string()).optional(),
  lorebooks: z.array(personaLinkedLorebookSchema).optional(),
  behavior: behaviorSchema.optional(),
  customInstruction: z.string().optional(),
});
export type Persona = z.infer<typeof personaSchema>;

/** Fields submitted when creating or editing a persona. */
export const personaFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Give your persona a name.")
    .max(60, "Keep the name under 60 characters."),
  inChatName: z
    .string()
    .trim()
    .max(60, "Keep the in-session name under 60 characters.")
    .optional(),
  description: z.string().trim(),
  avatarUrl: z.string().nullable().optional(),
  avatarKey: z.string().nullable().optional(),
  isDefault: z.boolean().optional(),
  /** Lorebooks linked to this persona, in insertion order. */
  lorebookIds: z
    .array(z.string().trim().min(1).max(200))
    .max(20, "Link up to 20 lorebooks.")
    .optional(),
  behavior: behaviorSchema.optional(),
  customInstruction: z
    .string()
    .trim()
    .max(4000, "Keep the custom instruction under 4,000 characters.")
    .optional(),
});
export type PersonaFormValues = z.infer<typeof personaFormSchema>;

/** A named rewrite style that translates the reader's messages. */
export const translatorSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1),
  instructions: z.string(),
});
export type Translator = z.infer<typeof translatorSchema>;

export const translatorFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Give the translator a name.")
    .max(60, "Keep the name under 60 characters."),
  instructions: z
    .string()
    .trim()
    .max(4000, "Keep the instructions under 4,000 characters."),
});
export type TranslatorFormValues = z.infer<typeof translatorFormSchema>;

/** Fields edited on the profile page. */
export const profileFormSchema = z.object({
  username: usernameSchema,
  displayName: z
    .string()
    .trim()
    .min(1, "Pick a display name.")
    .max(40, "Keep the name under 40 characters."),
  bio: z.string().trim().max(280, "Keep the bio under 280 characters."),
});
export type ProfileFormValues = z.infer<typeof profileFormSchema>;

/** Flatten zod issues into the first message per top-level field. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const issue of error.issues) {
    const [key] = issue.path;
    if (typeof key === "string" && !(key in errors)) {
      errors[key] = issue.message;
    }
  }
  return errors;
}

/** A single card shown in the browse catalogs. */
export const catalogItemSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  description: z.string(),
  byline: z.string(),
  tags: z.array(z.string().trim().toLowerCase()),
  meta: z.string(),
});
export type CatalogItem = z.infer<typeof catalogItemSchema>;

/** A row from the `todos` table used by the Supabase starter. */
export const todoSchema = z.object({
  id: z.union([z.string(), z.number()]),
  name: z.string().min(1).trim().max(280),
  inserted_at: z.iso.datetime().nullish(),
});
export type Todo = z.infer<typeof todoSchema>;

/**
 * Normalize free-form input into a valid todo name.
 * Returns `null` instead of throwing so callers can branch on invalid input.
 */
export function formatTodoName(value: unknown): string | null {
  const result = z.string().min(1).trim().max(280).safeParse(value);
  return result.success ? result.data : null;
}
