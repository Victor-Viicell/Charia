import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { envSchema } from "~/lib/schemas";

/**
 * The Supabase client, or `null` when the deployment was built without its two variables.
 *
 * **This module must never throw at import.** It used to, and because the router imports every page
 * eagerly, one missing variable took the whole bundle down: `charia.vercel.app` served a solid white
 * page whose body was empty — no error a visitor could act on, and nothing in the page to say why. A
 * configuration gap has to degrade to "this feature is off", not to "the site is gone".
 *
 * Setting `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in the host's environment turns
 * every caller back on at build time; nothing else has to change.
 */
const parsed = envSchema.safeParse(import.meta.env);

export const supabase: SupabaseClient | null = parsed.success
  ? createClient(
      parsed.data.VITE_SUPABASE_URL,
      parsed.data.VITE_SUPABASE_PUBLISHABLE_KEY,
    )
  : null;

/** Why the client is missing, for the screen that needs it. */
export const supabaseProblem: string | null = parsed.success
  ? null
  : "Supabase is not configured: set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY.";

/** The client, or a thrown explanation — for callers that cannot do anything useful without it. */
export function requireSupabase(): SupabaseClient {
  if (!supabase) throw new Error(supabaseProblem ?? "Supabase is not configured.");
  return supabase;
}
