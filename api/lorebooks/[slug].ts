import { getLorebook } from "../../server/lorebooks";
import { json } from "../../server/http";

export const config = { runtime: "edge" };

/** Item endpoint: `GET /api/lorebooks/:slug`. */
export default function handler(request: Request): Promise<Response> {
  if (request.method !== "GET") {
    return Promise.resolve(json({ error: "Method not allowed" }, 405));
  }
  const slug = decodeURIComponent(
    new URL(request.url).pathname.replace(/^\/api\/lorebooks\//, ""),
  );
  if (!slug) return Promise.resolve(json({ error: "Missing slug." }, 400));
  return getLorebook(request, slug);
}
