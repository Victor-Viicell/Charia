/// <reference types="bun" />

import botsCollection from "../api/bots";
import botItem from "../api/bots/[slug]";
import lorebooksCollection from "../api/lorebooks";
import lorebookItem from "../api/lorebooks/[slug]";
import tagsCollection from "../api/tags";
import uploadDelete from "../api/uploads/delete";
import uploadthingHandler from "../api/uploadthing";
import { auth } from "./auth";

/**
 * Local API server for development. Vite proxies `/api` here (see
 * `vite.config.ts`), so the browser keeps a single origin `:1420` and cookies
 * behave exactly like production on Vercel.
 *
 * Run with `bun run dev:all` (Vite + this server), or `bun run dev:api` on its
 * own if Vite is already running.
 */
const port = Number(process.env.API_PORT ?? 3001);
const publicBase = process.env.BETTER_AUTH_URL ?? "http://localhost:1420";

/**
 * Rebuild the request against the public base URL so Better Auth and
 * UploadThing generate absolute URLs for the origin the browser actually uses,
 * not the internal proxy port.
 */
async function rewrite(request: Request): Promise<Request> {
  const url = new URL(request.url);
  const init: RequestInit = {
    method: request.method,
    headers: request.headers,
  };
  if (request.method !== "GET" && request.method !== "HEAD") {
    init.body = await request.arrayBuffer();
  }
  return new Request(new URL(url.pathname + url.search, publicBase), init);
}

const server = Bun.serve({
  port,
  async fetch(request) {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith("/api/auth")) {
      return auth.handler(await rewrite(request));
    }
    if (pathname === "/api/uploadthing") {
      return uploadthingHandler.fetch(await rewrite(request));
    }
    if (pathname === "/api/uploads/delete") {
      return uploadDelete.fetch(await rewrite(request));
    }
    if (pathname === "/api/bots") {
      return botsCollection.fetch(await rewrite(request));
    }
    if (pathname.startsWith("/api/bots/")) {
      return botItem.fetch(await rewrite(request));
    }
    if (pathname === "/api/lorebooks") {
      return lorebooksCollection.fetch(await rewrite(request));
    }
    if (pathname.startsWith("/api/lorebooks/")) {
      return lorebookItem.fetch(await rewrite(request));
    }
    if (pathname === "/api/tags") {
      return tagsCollection.fetch(await rewrite(request));
    }
    return new Response("Not found", { status: 404 });
  },
});

console.log(
  `API dev server on http://localhost:${server.port} (public base ${publicBase})`,
);
