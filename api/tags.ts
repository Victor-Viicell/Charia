import { listTags } from "../server/tags";

export const config = { runtime: "edge" };

/** `GET /api/tags` — canonical tag list with usage counts. */
export default function handler(request: Request): Promise<Response> {
  if (request.method !== "GET") {
    return Promise.resolve(new Response("Method not allowed", { status: 405 }));
  }
  return listTags();
}
