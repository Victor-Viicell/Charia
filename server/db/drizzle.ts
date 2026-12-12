import { createClient } from "@libsql/client/web";
import { drizzle } from "drizzle-orm/libsql";

/**
 * Drizzle client over Turso Cloud, used by Better Auth and the data API.
 *
 * `@libsql/client/web` is fetch-based, so this module runs on Vercel's Node.js
 * runtime (and any other `fetch`-capable host). The fallback URL keeps the module importable
 * during builds/schema generation when env vars are absent; any real query
 * without `TURSO_URL` will fail loudly instead of crashing at import time.
 */
const url =
  process.env.TURSO_URL ??
  process.env.TURSO_DATABASE_URL ??
  "libsql://invalid.local";

const authToken = process.env.TURSO_TOKEN ?? process.env.TURSO_AUTH_TOKEN;

export const db = drizzle(createClient({ url, authToken }));
