/**
 * Public deployment diagnostics. Reports which environment variables are
 * present (booleans only — never values of secrets) and whether the Turso
 * round-trip succeeds.
 *
 * The database module is imported lazily so that a module-resolution or
 * bundling failure is returned as data instead of crashing the invocation with
 * an opaque `FUNCTION_INVOCATION_FAILED`.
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
  "DEEPSEEK_API_KEY",
  "OPENROUTER_API_KEY",
] as const;

export function missingAuthEnv(): string[] {
  const missing: string[] = [];
  for (const key of ["BETTER_AUTH_URL", "BETTER_AUTH_SECRET"] as const) {
    if (!process.env[key]) missing.push(key);
  }

  const url = process.env.TURSO_URL ?? process.env.TURSO_DATABASE_URL;
  const token = process.env.TURSO_TOKEN ?? process.env.TURSO_AUTH_TOKEN;
  const remote = /^(libsql|https?):\/\//.test(url ?? "");
  if (!url) missing.push("TURSO_URL");
  else if (remote && !token) missing.push("TURSO_TOKEN");

  const base = process.env.BETTER_AUTH_URL;
  if (
    base &&
    process.env.NODE_ENV === "production" &&
    /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0)([:/]|$)/.test(base)
  ) {
    missing.push("BETTER_AUTH_URL (points at localhost)");
  }

  return missing;
}

function describe(error: unknown): Record<string, unknown> {
  if (!(error instanceof Error)) return { message: String(error) };
  return {
    name: error.name,
    message: error.message,
    code: (error as { code?: string }).code,
    stack: error.stack?.split("\n").slice(0, 6).join("\n"),
  };
}

export async function handleHealth(): Promise<Response> {
  const result: Record<string, unknown> = {
    env: Object.fromEntries(
      VARIABLES.map((key) => [key, Boolean(process.env[key])]),
    ),
    authUrl: process.env.BETTER_AUTH_URL ?? null,
    missing: missingAuthEnv(),
  };

  try {
    const [{ sql: tag }, { db }] = await Promise.all([
      import("drizzle-orm"),
      import("./db/drizzle.js"),
    ]);
    await db.run(tag`select 1`);
    result.database = "ok";
  } catch (error) {
    result.database = "error";
    result.databaseError = describe(error);
  }

  return Response.json(result);
}
