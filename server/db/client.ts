import {
  connect,
  type Connection,
} from "@tursodatabase/serverless";

/**
 * Turso Cloud connection for server-side code (Vercel Functions, edge runtimes).
 *
 * The serverless driver is fetch-only, so it runs wherever `fetch` exists.
 * Never import this from client code: it reads server secrets that must not
 * reach the browser bundle.
 */

let connection: Connection | undefined;

export function getDb(): Connection {
  if (connection) return connection;

  const url = process.env.TURSO_URL ?? process.env.TURSO_DATABASE_URL;
  const authToken = process.env.TURSO_TOKEN ?? process.env.TURSO_AUTH_TOKEN;

  if (!url) {
    throw new Error(
      "Turso is not configured: set TURSO_URL (and TURSO_TOKEN).",
    );
  }

  connection = connect({ url, authToken });
  return connection;
}

export type { Connection };
