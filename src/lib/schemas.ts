import { z } from "zod";

import { behaviorSchema } from "./behavior";

/** Local environment variables, validated once when the Supabase client boots. */
export const envSchema = z.object({
  VITE_SUPABASE_URL: z.url(),
  VITE_SUPABASE_PUBLISHABLE_KEY: z.string().min(1),
});

/** Subscription plans a user can be on. */
export const planSchema = z.enum(["free", "plus", "pro"]);
export type Plan = z.infer<typeof planSchema>;

/** A signed-in user as persisted in local storage. */
export const authUserSchema = z.object({
  username: z.string().min(1).trim().toLowerCase(),
  displayName: z.string().min(1).trim(),
  email: z.string().trim().toLowerCase(),
  plan: planSchema,
  joinedAt: z.iso.datetime(),
});
export type AuthUser = z.infer<typeof authUserSchema>;

/** Who can see a piece of content once it is published. */
export const visibilitySchema = z.enum([
  "public",
  "unlisted",
  "private",
]);
export type Visibility = z.infer<typeof visibilitySchema>;

const tagListSchema = z
  .array(z.string().trim().min(1))
  .max(8, "Use up to 8 tags.");

/** A single opening message, optionally labelled for the in-chat switcher. */
export const greetingSchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, "Write the greeting message.")
    .max(1000, "Keep each greeting under 1000 characters."),
  label: z.string().trim().max(30, "Keep the label under 30 characters."),
});
export type Greeting = z.infer<typeof greetingSchema>;

/** The ordered list of greetings a bot can start a chat with. */
export const greetingsSchema = z
  .array(greetingSchema)
  .min(1, "Write at least one greeting.")
  .max(10, "Use up to 10 greetings.");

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
      .max(1000, "Keep the note under 1000 characters."),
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
    /** Extra instructions appended to the end of the system prompt. */
    customInstruction: z
      .string()
      .trim()
      .max(2000, "Keep the custom instruction under 2000 characters."),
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

/** Everything the lorebook creation form submits. */
export const lorebookFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Give your lorebook a name.")
    .max(80, "Keep the name under 80 characters."),
  summary: z.string().trim().max(200, "Keep the summary under 200 characters."),
  body: z.string().trim().min(1, "Write the first entry."),
  tags: tagListSchema,
  visibility: visibilitySchema,
});
export type LorebookFormValues = z.infer<typeof lorebookFormSchema>;

/** Fields edited on the profile page. */
export const profileFormSchema = z.object({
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
