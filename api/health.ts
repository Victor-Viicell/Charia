import { sql } from "drizzle-orm";

import { db } from "../server/db/drizzle";

/**
 * Public deployment diagnostics. Reports which environment variables are
 * present (booleans only — never values of secrets) and whether the Turso
 * round-trip succeeds. Safe to keep behind no auth: it exposes no credentials.
 */
const VARIABLES = [
  "BETTER_AUTH_URL",
  "BETTER_AUTH_SECRET",
  "TURSO_URL",
  "TURSO_TOKEN",
  "GOOGLE_CLIENT_ID",
  "DISCORD_CLIENT_ID",
  "GITHUB_CLIENT_ID",
  "UPLOADTHING_TOKEN",
] as const;

export default {
  async fetch(request: Request): Promise<Response> {
    if (request.method !== "GET") {
      return new Response("Method not allowed", { status: 405 });
    }

    const result: Record<string, unknown> = {
      env: Object.fromEntries(
        VARIABLES.map((key) => [key, Boolean(process.env[key])]),
      ),
      authUrl: process.env.BETTER_AUTH_URL ?? null,
    };

    try {
      await db.run(sql`select 1`);
      result.database = "ok";
    } catch (error) {
      result.database = "error";
      result.databaseError =
        error instanceof Error ? error.message : String(error);
    }

    return Response.json(result);
  },
};
