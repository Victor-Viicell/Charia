import { z } from "zod";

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
