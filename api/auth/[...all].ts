import { auth } from "../../server/auth";

/**
 * Better Auth's handler is Web-standard (`Request` → `Response`).
 *
 * It runs on the Node.js runtime, not Edge: Better Auth imports deep
 * `@better-auth/core/*` paths and `@effect`/OpenTelemetry, which Vercel's Edge
 * bundler rejects. OAuth callbacks land here too:
 * `${BETTER_AUTH_URL}/api/auth/callback/{google|discord|github}`.
 */
export default {
  fetch(request: Request): Promise<Response> {
    return auth.handler(request);
  },
};
