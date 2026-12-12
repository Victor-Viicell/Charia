import { createClient } from "@libsql/client/web";
import { drizzle } from "drizzle-orm/libsql/web";

/**
 * Drizzle client over Turso Cloud, used by Better Auth and the data API.
 *
 * `drizzle-orm/libsql/web` re-exports the driver against `@libsql/client/web`
 * instead of the Node entry. The Node entry eagerly loads the native `libsql`
 * package, which Vercel cannot trace into a function bundle and which is
 * unnecessary for remote (HTTP) Turso. The fallback URL keeps the module importable
 * during builds/schema generation when env vars are absent; any real query
 * without `TURSO_URL` will fail loudly instead of crashing at import time.
 */
const url =
  process.env.TURSO_URL ??
  process.env.TURSO_DATABASE_URL ??
  "libsql://invalid.local";

const authToken = process.env.TURSO_TOKEN ?? process.env.TURSO_AUTH_TOKEN;

export const db = drizzle(createClient({ url, authToken }));
