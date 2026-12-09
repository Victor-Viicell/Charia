import { createClient } from "@supabase/supabase-js";

import { envSchema } from "~/lib/schemas";

const parsed = envSchema.safeParse(import.meta.env);

if (!parsed.success) {
  throw new Error(
    `Invalid Supabase environment variables:\n${parsed.error.message}`,
  );
}

const { VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY } = parsed.data;

export const supabase = createClient(
  VITE_SUPABASE_URL,
  VITE_SUPABASE_PUBLISHABLE_KEY,
);
