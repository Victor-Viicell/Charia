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

  if (path === "/api/billing/checkout") {
    if (req.method !== "POST") return methodNotAllowed();
    const { createCheckout } = await import("./billing.js");
    return createCheckout(req);
  }

  if (path === "/api/billing/preview-change") {
    if (req.method !== "POST") return methodNotAllowed();
    const { previewPlanChange } = await import("./billing.js");
    return previewPlanChange(req);
  }

  if (path === "/api/billing/ink-refill") {
    if (req.method !== "POST") return methodNotAllowed();
    const { createInkRefillCheckout } = await import("./billing.js");
    return createInkRefillCheckout(req);
  }

  if (path === "/api/billing/portal") {
    if (req.method !== "POST") return methodNotAllowed();
    const { createPortalSession } = await import("./billing.js");
    return createPortalSession(req);
  }

  if (path === "/api/billing/cancel") {
    if (req.method !== "POST") return methodNotAllowed();
    const { cancelSubscription } = await import("./billing.js");
    return cancelSubscription(req);
  }

  if (path === "/api/billing/resume") {
    if (req.method !== "POST") return methodNotAllowed();
    const { resumeSubscription } = await import("./billing.js");
    return resumeSubscription(req);
  }

  if (path === "/api/billing/summary") {
    if (req.method !== "GET") return methodNotAllowed();
    const { getBillingSummary } = await import("./billing.js");
    return getBillingSummary(req);
  }

  if (path === "/api/billing/webhook") {
    if (req.method !== "POST") return methodNotAllowed();
    const { handleBillingWebhook } = await import("./billing.js");
    return handleBillingWebhook(req);
  }

  if (path === "/api/ink") {
    if (req.method !== "GET") return methodNotAllowed();
    const { getInk } = await import("./ink.js");
    return getInk(req);
  }

  if (path === "/api/profile/preferences") {
    const { getProfilePreferences, updateProfilePreferences } = await import(
      "./profile-preferences.js"
    );
    if (req.method === "GET") return getProfilePreferences(req);
    if (req.method === "PUT" || req.method === "PATCH") {
      return updateProfilePreferences(req);
    }
    return methodNotAllowed();
  }

  if (path === "/api/uploadthing") return uploadthing(req);
  if (path === "/api/uploads/delete") return deleteUpload(req);

  if (path === "/api/personas") {
    const { listPersonas, createPersona } = await import("./personas.js");
    if (req.method === "GET") return listPersonas(req);
    if (req.method === "POST") return createPersona(req);
    return methodNotAllowed();
  }

  if (path === "/api/persona-defaults") {
    const { getPersonaDefaults, updatePersonaDefaults } = await import(
      "./persona-defaults.js"
    );
    if (req.method === "GET") return getPersonaDefaults(req);
    if (req.method === "PATCH" || req.method === "PUT") {
      return updatePersonaDefaults(req);
    }
    return methodNotAllowed();
  }

  if (path === "/api/translators") {
    const { listTranslators, createTranslator } = await import(
      "./translators.js"
    );
    if (req.method === "GET") return listTranslators(req);
    if (req.method === "POST") return createTranslator(req);
    return methodNotAllowed();
  }

  if (path.startsWith("/api/translators/")) {
    const id = decodeURIComponent(path.slice("/api/translators/".length));
    if (!id) return json({ error: "Missing translator id." }, 400);
    if (req.method === "PATCH" || req.method === "PUT") {
      const { updateTranslator } = await import("./translators.js");
      return updateTranslator(req, id);
    }
    if (req.method === "DELETE") {
      const { deleteTranslator } = await import("./translators.js");
      return deleteTranslator(req, id);
    }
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

  if (path === "/api/admin/reports") {
    if (req.method !== "GET") return methodNotAllowed();
    const { adminListReports } = await import("./admin-reports.js");
    return adminListReports(req);
  }

  if (path.startsWith("/api/admin/reports/")) {
    const id = decodeURIComponent(path.slice("/api/admin/reports/".length));
    if (!id) return json({ error: "Missing report id." }, 400);
    const { adminUpdateReport, adminDeleteReport } = await import(
      "./admin-reports.js"
    );
    if (req.method === "PATCH" || req.method === "PUT") {
      return adminUpdateReport(req, id);
    }
    if (req.method === "DELETE") return adminDeleteReport(req, id);
    return methodNotAllowed();
  }


  if (path.startsWith("/api/admin/users/")) {
    const id = decodeURIComponent(path.slice("/api/admin/users/".length));
    if (!id) return json({ error: "Missing user id." }, 400);
    const { adminGetUser, adminUpdateUser, adminDeleteUser } = await import(
      "./admin-users.js"
    );
    if (req.method === "GET") return adminGetUser(req, id);
    if (req.method === "PATCH" || req.method === "PUT") {
      return adminUpdateUser(req, id);
    }
    if (req.method === "DELETE") return adminDeleteUser(req, id);
    return methodNotAllowed();
  }

  if (path.startsWith("/api/admin/bots/")) {
    const slug = decodeURIComponent(path.slice("/api/admin/bots/".length));
    if (!slug) return json({ error: "Missing bot slug." }, 400);
    if (req.method !== "DELETE") return methodNotAllowed();
    const { adminDeleteBot } = await import("./admin-content.js");
    return adminDeleteBot(req, slug);
  }

  if (path.startsWith("/api/admin/lorebooks/")) {
    const slug = decodeURIComponent(
      path.slice("/api/admin/lorebooks/".length),
    );
    if (!slug) return json({ error: "Missing lorebook slug." }, 400);
    if (req.method !== "DELETE") return methodNotAllowed();
    const { adminDeleteLorebook } = await import("./admin-content.js");
    return adminDeleteLorebook(req, slug);
  }

  if (path === "/api/engagement") {
    const { getEngagement, updateEngagement } = await import(
      "./engagement.js"
    );
    if (req.method === "GET") return getEngagement(req);
    if (req.method === "POST") return updateEngagement(req);
    return methodNotAllowed();
  }

  if (path === "/api/favorites") {
    if (req.method !== "GET") return methodNotAllowed();
    const { listFavorites } = await import("./engagement.js");
    return listFavorites(req);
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

  if (path === "/api/leaderboard") {
    if (req.method !== "GET") return methodNotAllowed();
    const { getLeaderboard } = await import("./leaderboard.js");
    return getLeaderboard();
  }

  if (path === "/api/users") {
    if (req.method !== "GET") return methodNotAllowed();
    const { listUsers } = await import("./users.js");
    return listUsers();
  }

  if (path.startsWith("/api/users/")) {
    if (req.method !== "GET") return methodNotAllowed();
    const username = decodeURIComponent(path.slice("/api/users/".length));
    if (!username) return json({ error: "Missing username." }, 400);
    const { getUser } = await import("./users.js");
    return getUser(req, username);
  }

  if (path === "/api/follows") {
    const { getFollows, setFollow } = await import("./follows.js");
    if (req.method === "GET") return getFollows(req);
    if (req.method === "POST") return setFollow(req);
    return methodNotAllowed();
  }

  if (path === "/api/notifications") {
    if (req.method !== "GET") return methodNotAllowed();
    const { listNotifications } = await import("./notifications.js");
    return listNotifications(req);
  }

  if (path === "/api/notifications/unread-count") {
    if (req.method !== "GET") return methodNotAllowed();
    const { unreadNotificationCount } = await import("./notifications.js");
    return unreadNotificationCount(req);
  }

  if (path === "/api/notifications/read-all") {
    if (req.method !== "POST") return methodNotAllowed();
    const { markAllNotificationsRead } = await import("./notifications.js");
    return markAllNotificationsRead(req);
  }

  if (path.startsWith("/api/notifications/")) {
    const rest = path.slice("/api/notifications/".length);
    const [rawId, action] = rest.split("/");
    const id = decodeURIComponent(rawId ?? "");
    if (!id) return json({ error: "Missing notification id." }, 400);
    if (action === "read") {
      if (req.method !== "POST") return methodNotAllowed();
      const { markNotificationRead } = await import("./notifications.js");
      return markNotificationRead(req, id);
    }
    if (!action) {
      if (req.method !== "DELETE") return methodNotAllowed();
      const { deleteNotification } = await import("./notifications.js");
      return deleteNotification(req, id);
    }
    return json({ error: "Not found" }, 404);
  }

  if (path === "/api/blocks") {
    const { listBlocks, setBlock } = await import("./blocks.js");
    if (req.method === "GET") return listBlocks(req);
    if (req.method === "POST") return setBlock(req);
    return methodNotAllowed();
  }

  if (path === "/api/secrets") {
    const { getSecrets, updateSecrets } = await import("./secrets.js");
    if (req.method === "GET") return getSecrets(req);
    if (req.method === "PATCH" || req.method === "PUT") {
      return updateSecrets(req);
    }
    return methodNotAllowed();
  }

  if (path === "/api/sessions") {
    const { listSessions, openSession } = await import("./sessions.js");
    if (req.method === "GET") return listSessions(req);
    if (req.method === "POST") return openSession(req);
    return methodNotAllowed();
  }

  if (path.startsWith("/api/sessions/")) {
    const rest = path.slice("/api/sessions/".length);
    const [rawId, action, third, fourth] = rest.split("/");
    const sessionId = decodeURIComponent(rawId ?? "");
    if (!sessionId) return json({ error: "Missing session id." }, 400);
    if (action === "memory" && third === "generate") {
      if (req.method !== "POST") return methodNotAllowed();
      const { generateSessionSummary } = await import("./sessions.js");
      return generateSessionSummary(req, sessionId);
    }
    if (action === "messages") {
      if (!third) {
        if (req.method !== "POST") return methodNotAllowed();
        const { sendMessage } = await import("./sessions.js");
        return sendMessage(req, sessionId);
      }
      const messageId = decodeURIComponent(third);
      if (!messageId) return json({ error: "Missing message id." }, 400);
      if (fourth === "regenerate") {
        if (req.method !== "POST") return methodNotAllowed();
        const { regenerateMessage } = await import("./sessions.js");
        return regenerateMessage(req, sessionId, messageId);
      }
      if (fourth === "pin") {
        if (req.method !== "PUT" && req.method !== "PATCH") {
          return methodNotAllowed();
        }
        const { setMessagePinned } = await import("./sessions.js");
        return setMessagePinned(req, sessionId, messageId);
      }
      if (!fourth) {
        if (req.method === "PATCH" || req.method === "PUT") {
          const { editMessage } = await import("./sessions.js");
          return editMessage(req, sessionId, messageId);
        }
        if (req.method === "DELETE") {
          const { deleteMessage } = await import("./sessions.js");
          return deleteMessage(req, sessionId, messageId);
        }
      }
      return methodNotAllowed();
    }
    if (action === "fork") {
      if (req.method !== "POST") return methodNotAllowed();
      const { forkSession } = await import("./sessions.js");
      return forkSession(req, sessionId);
    }
    if (action === "archive") {
      if (req.method !== "POST") return methodNotAllowed();
      const { archiveSession } = await import("./sessions.js");
      return archiveSession(req, sessionId);
    }
    if (action === "new") {
      if (req.method !== "POST") return methodNotAllowed();
      const { newSession } = await import("./sessions.js");
      return newSession(req, sessionId);
    }
    if (action === "active") {
      if (req.method !== "POST") return methodNotAllowed();
      const { setActiveMessage } = await import("./sessions.js");
      return setActiveMessage(req, sessionId);
    }
    if (action === "impersonate") {
      if (req.method !== "POST") return methodNotAllowed();
      const { impersonateSession } = await import("./sessions.js");
      return impersonateSession(req, sessionId);
    }
    if (action === "refresh") {
      if (req.method !== "POST") return methodNotAllowed();
      const { refreshSessionSnapshot } = await import("./sessions.js");
      return refreshSessionSnapshot(req, sessionId);
    }
    if (action === "overrides") {
      if (req.method !== "PUT" && req.method !== "PATCH") {
        return methodNotAllowed();
      }
      const { setSessionOverrides } = await import("./sessions.js");
      return setSessionOverrides(req, sessionId);
    }
    if (!action) {
      if (req.method === "GET") {
        const { getSession } = await import("./sessions.js");
        return getSession(req, sessionId);
      }
      if (req.method === "PATCH") {
        const { updateSession } = await import("./sessions.js");
        return updateSession(req, sessionId);
      }
      if (req.method === "DELETE") {
        const { deleteSession } = await import("./sessions.js");
        return deleteSession(req, sessionId);
      }
      return methodNotAllowed();
    }
    return json({ error: "Not found" }, 404);
  }

  if (path === "/api/bots") {
    const { createBot, listBots } = await import("./bots.js");
    if (req.method === "POST") return createBot(req);
    if (req.method === "GET") return listBots(req);
    return methodNotAllowed();
  }

  if (path.startsWith("/api/bots/")) {
    const rest = path.slice("/api/bots/".length);
    const [rawSlug, action] = rest.split("/");
    const slug = decodeURIComponent(rawSlug ?? "");
    if (!slug) return json({ error: "Missing slug." }, 400);
    if (action === "localization") {
      if (req.method !== "PATCH" && req.method !== "PUT") {
        return methodNotAllowed();
      }
      const { updateBotLocalization } = await import("./localization.js");
      return updateBotLocalization(req, slug);
    }
    if (action) return json({ error: "Not found" }, 404);
    if (req.method === "PATCH" || req.method === "PUT") {
      const { updateBot } = await import("./bots.js");
      return updateBot(req, slug);
    }
    if (req.method !== "GET") return methodNotAllowed();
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
    const rest = path.slice("/api/lorebooks/".length);
    const [rawSlug, action] = rest.split("/");
    const slug = decodeURIComponent(rawSlug ?? "");
    if (!slug) return json({ error: "Missing slug." }, 400);
    if (action === "localization") {
      if (req.method !== "PATCH" && req.method !== "PUT") {
        return methodNotAllowed();
      }
      const { updateLorebookLocalization } = await import("./localization.js");
      return updateLorebookLocalization(req, slug);
    }
    if (action) return json({ error: "Not found" }, 404);
    if (req.method === "PATCH" || req.method === "PUT") {
      const { updateLorebook } = await import("./lorebooks.js");
      return updateLorebook(req, slug);
    }
    if (req.method !== "GET") return methodNotAllowed();
    const { getLorebook } = await import("./lorebooks.js");
    return getLorebook(req, slug);
  }

  if (path === "/api/localize/translate") {
    if (req.method !== "POST") return methodNotAllowed();
    const { translateText } = await import("./localization.js");
    return translateText(req);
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
