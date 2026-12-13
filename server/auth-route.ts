/**
 * The single entry point for every Better Auth endpoint.
 *
 * The API is served by one Vercel Function (`api/index.ts`) which forwards
 * `/api/auth/*` here, so nested endpoints (`sign-in/social`,
 * `callback/:provider`) arrive intact.
 *
 * Configuration is checked before the auth module loads. Better Auth only
 * rejects a missing secret when `NODE_ENV=production`, so on a host like
 * Vercel a misconfigured deployment fails with an opaque 500; naming the
 * missing variables (never their values) makes that obvious from the response
 * and the function log. The auth module also loads lazily so a genuine
 * failure is logged with its real message instead of crashing the invocation.
 */
import { missingAuthEnv } from "./health.js";

function unavailable(message: string): Response {
  return new Response(message, {
    status: 500,
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}

export async function handleAuth(request: Request): Promise<Response> {
  const missing = missingAuthEnv();
  if (missing.length > 0) {
    const message = `Authentication is unavailable: missing ${missing.join(", ")}.`;
    console.error(`[auth] ${message}`);
    return unavailable(message);
  }

  try {
    const { auth } = await import("./auth.js");
    return await auth.handler(request);
  } catch (error) {
    console.error("[auth] failed to handle request", error);
    return unavailable("Authentication is unavailable.");
  }
}
