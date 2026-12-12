/**
 * The single entry point for every Better Auth endpoint.
 *
 * Vercel's `api/` router matches one dynamic segment per file, so a
 * `[...all].ts` file only covers one-segment paths (`/api/auth/ok`,
 * `/api/auth/get-session`). The nested endpoints Better Auth needs —
 * `sign-in/social`, `callback/:provider` — are routed by the files in
 * `api/auth/sign-in/` and `api/auth/callback/`, and all of them land here.
 *
 * Configuration is checked before the auth module loads. Better Auth only
 * rejects a missing secret when `NODE_ENV=production`, so on a host like
 * Vercel a misconfigured deployment fails with an opaque 500; naming the
 * missing variables (never their values) makes that obvious from the response
 * and the function log. The auth module also loads lazily so a genuine
 * failure is logged with its real message instead of crashing the invocation.
 */

const REQUIRED = ["BETTER_AUTH_URL", "BETTER_AUTH_SECRET"] as const;

/** Names of required variables that are absent or empty. */
function missingEnv(): string[] {
  const missing: string[] = REQUIRED.filter((key) => !process.env[key]);

  const url = process.env.TURSO_URL ?? process.env.TURSO_DATABASE_URL;
  const token = process.env.TURSO_TOKEN ?? process.env.TURSO_AUTH_TOKEN;
  const remote = /^(libsql|https?):\/\//.test(url ?? "");
  if (!url) missing.push("TURSO_URL");
  else if (remote && !token) missing.push("TURSO_TOKEN");

  // A base URL left pointing at localhost makes OAuth redirects unreachable
  // and cookies fail cross-origin; it is always a misconfiguration on a
  // deployed host, never a deliberate choice.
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

function unavailable(message: string): Response {
  return new Response(message, {
    status: 500,
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}

export async function handleAuth(request: Request): Promise<Response> {
  const missing = missingEnv();
  if (missing.length > 0) {
    const message = `Authentication is unavailable: missing ${missing.join(", ")}.`;
    console.error(`[auth] ${message}`);
    return unavailable(message);
  }

  try {
    const { auth } = await import("./auth");
    return await auth.handler(request);
  } catch (error) {
    console.error("[auth] failed to handle request", error);
    return unavailable("Authentication is unavailable.");
  }
}
