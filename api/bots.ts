import { createBot, listBots } from "../server/bots";

/** Collection endpoint: `GET /api/bots`, `POST /api/bots`. */
export default {
  fetch(request: Request): Promise<Response> {
    if (request.method === "POST") return createBot(request);
    if (request.method === "GET") return listBots(request);
    return Promise.resolve(
      new Response("Method not allowed", { status: 405 }),
    );
  },
};
