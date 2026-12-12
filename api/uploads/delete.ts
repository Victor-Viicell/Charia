import { auth } from "../../server/auth";
import { json, readJson } from "../../server/http";
import { utapi } from "../../server/uploadthing";

export const config = { runtime: "edge" };

/**
 * `POST /api/uploads/delete` — delete an uploaded file by key.
 *
 * Called by the create form when an upload succeeded but the follow-up bot
 * creation failed, so the file doesn't linger. Requires a signed-in user;
 * keys are unguessable random identifiers issued by UploadThing.
 */
export default async function handler(request: Request): Promise<Response> {
  if (request.method !== "POST") {
    return json({ error: "Method not allowed" }, 405);
  }

  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.user) {
    return json({ error: "Unauthorized" }, 401);
  }

  const body = (await readJson(request)) as { key?: unknown } | undefined;
  if (!body || typeof body.key !== "string" || body.key.length === 0) {
    return json({ error: "Missing file key." }, 400);
  }

  try {
    await utapi.deleteFiles(body.key);
  } catch {
    // A failed cleanup shouldn't block the client; the file can be purged
    // later by a maintenance job.
  }
  return json({ ok: true });
}
