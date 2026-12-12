import { createBot, listBots } from "../server/bots";

export const config = { runtime: "edge" };

/** Collection endpoint: `GET /api/bots`, `POST /api/bots`. */
export default function handler(request: Request): Promise<Response> {
  if (request.method === "POST") return createBot(request);
  if (request.method === "GET") return listBots(request);
  return Promise.resolve(
    new Response("Method not allowed", { status: 405 }),
  );
}
