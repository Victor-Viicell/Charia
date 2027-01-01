import { and, asc, eq } from "drizzle-orm";

import { translatorFormSchema } from "../src/lib/schemas.js";
import { auth } from "./auth.js";
import { db } from "./db/drizzle.js";
import { chatSessions, translators, type TranslatorRow } from "./db/schema.js";
import { json, readJson } from "./http.js";

function toTranslator(row: TranslatorRow) {
  return {
    id: row.id,
    name: row.name,
    instructions: row.instructions ?? "",
  };
}

async function currentUserId(request: Request): Promise<string | null> {
  const session = await auth.api.getSession({ headers: request.headers });
  return session?.user?.id ?? null;
}

/** `GET /api/translators` — the signed-in user's saved translators. */
export async function listTranslators(request: Request): Promise<Response> {
  const userId = await currentUserId(request);
  if (!userId) {
    return json({ error: "Sign in to view your translators." }, 401);
  }

  const rows = await db
    .select()
    .from(translators)
    .where(eq(translators.userId, userId))
    .orderBy(asc(translators.createdAt));
  return json({ translators: rows.map(toTranslator) });
}

/** `POST /api/translators` — create a translator for the signed-in user. */
export async function createTranslator(request: Request): Promise<Response> {
  const userId = await currentUserId(request);
  if (!userId) {
    return json({ error: "Sign in to create a translator." }, 401);
  }

  const parsed = translatorFormSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return json(
      {
        error: parsed.error.issues[0]?.message ?? "Invalid translator.",
        issues: parsed.error.issues,
      },
      400,
    );
  }

  const now = new Date();
  const row: TranslatorRow = {
    id: crypto.randomUUID(),
    userId,
    name: parsed.data.name,
    instructions: parsed.data.instructions,
    createdAt: now,
    updatedAt: now,
  };
  try {
    await db.insert(translators).values(row);
  } catch {
    return json({ error: "Could not save the translator. Try again." }, 500);
  }
  return json({ translator: toTranslator(row) }, 201);
}

/** `PATCH /api/translators/:id` — edit one of the caller's translators. */
export async function updateTranslator(
  request: Request,
  id: string,
): Promise<Response> {
  const userId = await currentUserId(request);
  if (!userId) {
    return json({ error: "Sign in to edit a translator." }, 401);
  }

  const parsed = translatorFormSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return json(
      {
        error: parsed.error.issues[0]?.message ?? "Invalid translator.",
        issues: parsed.error.issues,
      },
      400,
    );
  }

  const [updated] = await db
    .update(translators)
    .set({
      name: parsed.data.name,
      instructions: parsed.data.instructions,
      updatedAt: new Date(),
    })
    .where(and(eq(translators.id, id), eq(translators.userId, userId)))
    .returning();
  if (!updated) {
    return json({ error: "Translator not found." }, 404);
  }
  return json({ translator: toTranslator(updated) });
}

/** `DELETE /api/translators/:id` — remove one of the caller's translators. */
export async function deleteTranslator(
  request: Request,
  id: string,
): Promise<Response> {
  const userId = await currentUserId(request);
  if (!userId) {
    return json({ error: "Sign in to delete a translator." }, 401);
  }

  const [deleted] = await db
    .delete(translators)
    .where(and(eq(translators.id, id), eq(translators.userId, userId)))
    .returning({ id: translators.id });
  if (!deleted) {
    return json({ error: "Translator not found." }, 404);
  }

  // Sessions may still point at the deleted translator; clear those references.
  const sessionRows = await db
    .select({ id: chatSessions.id, settings: chatSessions.settings })
    .from(chatSessions)
    .where(eq(chatSessions.userId, userId));
  for (const sessionRow of sessionRows) {
    if (sessionRow.settings?.translatorId !== id) continue;
    const { translatorId: _removed, ...rest } = sessionRow.settings;
    await db
      .update(chatSessions)
      .set({ settings: Object.keys(rest).length > 0 ? rest : null })
      .where(eq(chatSessions.id, sessionRow.id));
  }

  return json({ ok: true });
}
