/**
 * The single entry point for every Better Auth endpoint.
 *
 * Vercel's `api/` router matches one dynamic segment per file, so a
 * `[...all].ts` file only covers one-segment paths (`/api/auth/ok`,
 * `/api/auth/get-session`). The nested endpoints Better Auth needs —
 * `sign-in/social`, `callback/:provider` — are routed by the files in
 * `api/auth/sign-in/` and `api/auth/callback/`, and all of them land here.
 *
 * The auth module loads lazily so a failure (for example a missing
 * `BETTER_AUTH_SECRET`, which Better Auth rejects in production) is logged
 * with its real message and answered as a plain 500, instead of crashing the
 * invocation with an opaque `FUNCTION_INVOCATION_FAILED`.
 */
export async function handleAuth(request: Request): Promise<Response> {
  try {
    const { auth } = await import("./auth");
    return await auth.handler(request);
  } catch (error) {
    console.error("[auth] failed to handle request", error);
    return new Response("Authentication is unavailable.", {
      status: 500,
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  }
}
