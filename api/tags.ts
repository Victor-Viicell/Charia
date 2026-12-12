import { listTags } from "../server/tags";

/** `GET /api/tags` — canonical tag list with usage counts. */
export default {
  fetch(request: Request): Promise<Response> {
    if (request.method !== "GET") {
      return Promise.resolve(
        new Response("Method not allowed", { status: 405 }),
      );
    }
    return listTags();
  },
};
