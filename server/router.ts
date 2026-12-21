import { json } from "./http.js";

/**
 * Routes every `/api/*` request that reaches `api/index.ts`.
 *
 * Vercel only registers static filenames under `api/` — bracket routes such as
 * `api/auth/[...all].ts` are never matched — so deployment sends each
 * `/api/<rest>` here with `<rest>` in the `__path` query parameter (see
 * `vercel.json`). Local development calls this router directly with the real
 * pathname. Either way, handlers receive a request whose URL is the real one.
 *
 * Every handler module is imported lazily: the router must stay loadable even
 * when a dependency (Turso, Better Auth) is broken, otherwise the health
 * endpoint could not report the failure.
 */

function requestPath(request: Request): string {
  const url = new URL(request.url);
  const rest = url.searchParams.get("__path");
  if (rest === null) return url.pathname;
  const path = `/api/${rest}`;
  return path.length > 4 ? path.replace(/\/+$/, "") : "/api";
}

function withPath(request: Request, pathname: string): Request {
  const url = new URL(request.url);
  url.pathname = pathname;
  url.searchParams.delete("__path");

  if (request.method === "GET" || request.method === "HEAD") {
    return new Request(url, {
      method: request.method,
      headers: request.headers,
      signal: request.signal,
    });
  }

  return new Request(url, {
    method: request.method,
    headers: request.headers,
    body: request.body,
    signal: request.signal,
    // Required by undici when forwarding a streamed body.
    duplex: "half",
  } as RequestInit);
}

function methodNotAllowed(): Response {
  return json({ error: "Method not allowed" }, 405);
}

let uploadthingHandler:
  | ((request: Request) => Promise<Response>)
  | undefined;

async function uploadthing(request: Request): Promise<Response> {
  if (!uploadthingHandler) {
    const [{ createRouteHandler }, { uploadRouter }] = await Promise.all([
      import("uploadthing/server"),
      import("./uploadthing.js"),
    ]);
    uploadthingHandler = createRouteHandler({ router: uploadRouter });
  }
  return uploadthingHandler(request);
}

async function deleteUpload(request: Request): Promise<Response> {
  if (request.method !== "POST") return methodNotAllowed();

  const [{ auth }, { readJson }, { utapi }] = await Promise.all([
    import("./auth.js"),
    import("./http.js"),
    import("./uploadthing.js"),
  ]);

  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.user) return json({ error: "Unauthorized" }, 401);

  const body = (await readJson(request)) as { key?: unknown } | undefined;
  if (!body || typeof body.key !== "string" || body.key.length === 0) {
    return json({ error: "Missing file key." }, 400);
  }

  try {
    await utapi.deleteFiles(body.key);
  } catch {
    // A failed cleanup shouldn't block the client; the file can be purged later.
  }
  return json({ ok: true });
}

async function dispatch(request: Request): Promise<Response> {
  const pathname = requestPath(request);
  const req = withPath(request, pathname);
  const path = new URL(req.url).pathname;

  if (path === "/api/health") {
    const { handleHealth } = await import("./health.js");
    return handleHealth();
  }

  if (path === "/api/auth" || path.startsWith("/api/auth/")) {
    const { handleAuth } = await import("./auth-route.js");
    return handleAuth(req);
  }

  if (path === "/api/uploadthing") return uploadthing(req);
  if (path === "/api/uploads/delete") return deleteUpload(req);

  if (path === "/api/personas") {
    const { listPersonas, createPersona } = await import("./personas.js");
    if (req.method === "GET") return listPersonas(req);
    if (req.method === "POST") return createPersona(req);
    return methodNotAllowed();
  }

  if (path.startsWith("/api/personas/")) {
    const id = decodeURIComponent(path.slice("/api/personas/".length));
    if (!id) return json({ error: "Missing persona id." }, 400);
    if (req.method === "PATCH" || req.method === "PUT") {
      const { updatePersona } = await import("./personas.js");
      return updatePersona(req, id);
    }
    if (req.method === "DELETE") {
      const { deletePersona } = await import("./personas.js");
      return deletePersona(req, id);
    }
    return methodNotAllowed();
  }

  if (path === "/api/reports") {
    if (req.method !== "POST") return methodNotAllowed();
    const { createReport } = await import("./reports.js");
    return createReport(req);
  }

  if (path === "/api/comments") {
    const { createComment, listComments } = await import("./comments.js");
    if (req.method === "GET") return listComments(req);
    if (req.method === "POST") return createComment(req);
    return methodNotAllowed();
  }

  if (path.startsWith("/api/comments/")) {
    const rest = path.slice("/api/comments/".length);
    const [rawId, action] = rest.split("/");
    const id = decodeURIComponent(rawId ?? "");
    if (!id) return json({ error: "Missing comment id." }, 400);
    if (action === "vote") {
      if (req.method !== "POST") return methodNotAllowed();
      const { voteComment } = await import("./comments.js");
      return voteComment(req, id);
    }
    if (!action) {
      if (req.method === "DELETE") {
        const { deleteComment } = await import("./comments.js");
        return deleteComment(req, id);
      }
      return methodNotAllowed();
    }
    return json({ error: "Not found" }, 404);
  }

  if (path === "/api/tags") {
    if (req.method !== "GET") return methodNotAllowed();
    const { listTags } = await import("./tags.js");
    return listTags();
  }

  if (path === "/api/bots") {
    const { createBot, listBots } = await import("./bots.js");
    if (req.method === "POST") return createBot(req);
    if (req.method === "GET") return listBots(req);
    return methodNotAllowed();
  }

  if (path.startsWith("/api/bots/")) {
    if (req.method !== "GET") return methodNotAllowed();
    const slug = decodeURIComponent(path.slice("/api/bots/".length));
    if (!slug) return json({ error: "Missing slug." }, 400);
    const { getBot } = await import("./bots.js");
    return getBot(req, slug);
  }

  if (path === "/api/lorebooks") {
    const { createLorebook, listLorebooks } = await import("./lorebooks.js");
    if (req.method === "POST") return createLorebook(req);
    if (req.method === "GET") return listLorebooks(req);
    return methodNotAllowed();
  }

  if (path.startsWith("/api/lorebooks/")) {
    if (req.method !== "GET") return methodNotAllowed();
    const slug = decodeURIComponent(path.slice("/api/lorebooks/".length));
    if (!slug) return json({ error: "Missing slug." }, 400);
    const { getLorebook } = await import("./lorebooks.js");
    return getLorebook(req, slug);
  }

  return json({ error: "Not found" }, 404);
}

export async function handleApi(request: Request): Promise<Response> {
  try {
    return await dispatch(request);
  } catch (error) {
    console.error("[api] unhandled error", error);
    return json(
      {
        error: "Internal error",
        detail: error instanceof Error ? error.message : String(error),
      },
      500,
    );
  }
}
