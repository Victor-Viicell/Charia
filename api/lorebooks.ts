import { createLorebook, listLorebooks } from "../server/lorebooks";

export const config = { runtime: "edge" };

/** Collection endpoint: `GET /api/lorebooks`, `POST /api/lorebooks`. */
export default function handler(request: Request): Promise<Response> {
  if (request.method === "POST") return createLorebook(request);
  if (request.method === "GET") return listLorebooks(request);
  return Promise.resolve(new Response("Method not allowed", { status: 405 }));
}
