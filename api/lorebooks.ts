import { createLorebook, listLorebooks } from "../server/lorebooks";

/** Collection endpoint: `GET /api/lorebooks`, `POST /api/lorebooks`. */
export default {
  fetch(request: Request): Promise<Response> {
    if (request.method === "POST") return createLorebook(request);
    if (request.method === "GET") return listLorebooks(request);
    return Promise.resolve(new Response("Method not allowed", { status: 405 }));
  },
};
