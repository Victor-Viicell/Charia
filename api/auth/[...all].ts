import { auth } from "../../server/auth";

/**
 * Better Auth's handler is Web-standard (`Request` → `Response`), so it runs
 * as a Vercel Edge Function. OAuth callbacks land here too:
 * `${BETTER_AUTH_URL}/api/auth/callback/{google|discord|github}`.
 */
export const config = { runtime: "edge" };

export default function handler(request: Request): Promise<Response> {
  return auth.handler(request);
}
