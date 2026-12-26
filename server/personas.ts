import { and, asc, eq, ne } from "drizzle-orm";

import { personaFormSchema } from "../src/lib/schemas.js";
import { auth } from "./auth.js";
import { db } from "./db/drizzle.js";
import { personas, type PersonaRow } from "./db/schema.js";
import { json, readJson } from "./http.js";
import { utapi } from "./uploadthing.js";

function toPersona(row: PersonaRow) {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    avatarUrl: row.avatarUrl ?? null,
    isDefault: Boolean(row.isDefault),
  };
}

async function currentUserId(request: Request): Promise<string | null> {
  const session = await auth.api.getSession({ headers: request.headers });
  return session?.user?.id ?? null;
}

async function clearOtherDefaults(userId: string, keepId: string): Promise<void> {
  await db
    .update(personas)
    .set({ isDefault: false })
    .where(and(eq(personas.userId, userId), ne(personas.id, keepId)));
}

/** `GET /api/personas` — the signed-in user's saved personas. */
export async function listPersonas(request: Request): Promise<Response> {
  const userId = await currentUserId(request);
  if (!userId) {
    return json({ error: "Sign in to view your personas." }, 401);
  }

  const rows = await db
    .select()
    .from(personas)
    .where(eq(personas.userId, userId))
    .orderBy(asc(personas.createdAt));

  return json({ personas: rows.map(toPersona) });
}

/** `POST /api/personas` — create a persona for the signed-in user. */
export async function createPersona(request: Request): Promise<Response> {
  const userId = await currentUserId(request);
  if (!userId) {
    return json({ error: "Sign in to create a persona." }, 401);
  }

  const parsed = personaFormSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return json(
      {
        error: parsed.error.issues[0]?.message ?? "Invalid persona.",
        issues: parsed.error.issues,
      },
      400,
    );
  }

  const now = new Date();
  const row: PersonaRow = {
    id: crypto.randomUUID(),
    userId,
    name: parsed.data.name,
    description: parsed.data.description,
    avatarUrl: parsed.data.avatarUrl ?? null,
    avatarKey: parsed.data.avatarKey ?? null,
    isDefault: Boolean(parsed.data.isDefault),
    createdAt: now,
    updatedAt: now,
  };

  try {
    await db.insert(personas).values(row);
    if (row.isDefault) await clearOtherDefaults(userId, row.id);
  } catch {
    if (row.avatarKey) {
      await utapi.deleteFiles(row.avatarKey).catch(() => undefined);
    }
    return json({ error: "Could not save the persona. Please try again." }, 500);
  }

  return json({ persona: toPersona(row) }, 201);
}

/** `PATCH /api/personas/:id` — edit one of the caller's personas. */
export async function updatePersona(
  request: Request,
  id: string,
): Promise<Response> {
  const userId = await currentUserId(request);
  if (!userId) {
    return json({ error: "Sign in to edit a persona." }, 401);
  }

  const parsed = personaFormSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return json(
      {
        error: parsed.error.issues[0]?.message ?? "Invalid persona.",
        issues: parsed.error.issues,
      },
      400,
    );
  }

  const [existing] = await db
    .select()
    .from(personas)
    .where(and(eq(personas.id, id), eq(personas.userId, userId)))
    .limit(1);
  if (!existing) {
    return json({ error: "Persona not found." }, 404);
  }

  const avatarUrl =
    parsed.data.avatarUrl !== undefined
      ? parsed.data.avatarUrl
      : existing.avatarUrl;
  const avatarKey =
    parsed.data.avatarKey !== undefined
      ? parsed.data.avatarKey
      : existing.avatarKey;
  const isDefault = parsed.data.isDefault ?? Boolean(existing.isDefault);

  const [updated] = await db
    .update(personas)
    .set({
      name: parsed.data.name,
      description: parsed.data.description,
      avatarUrl,
      avatarKey,
      isDefault,
      updatedAt: new Date(),
    })
    .where(and(eq(personas.id, id), eq(personas.userId, userId)))
    .returning();

  if (!updated) {
    return json({ error: "Persona not found." }, 404);
  }

  if (isDefault) await clearOtherDefaults(userId, id);

  if (existing.avatarKey && existing.avatarKey !== avatarKey) {
    await utapi.deleteFiles(existing.avatarKey).catch(() => undefined);
  }

  return json({ persona: toPersona(updated) });
}

/** `DELETE /api/personas/:id` — remove one of the caller's personas. */
export async function deletePersona(
  request: Request,
  id: string,
): Promise<Response> {
  const userId = await currentUserId(request);
  if (!userId) {
    return json({ error: "Sign in to delete a persona." }, 401);
  }

  const [deleted] = await db
    .delete(personas)
    .where(and(eq(personas.id, id), eq(personas.userId, userId)))
    .returning({ id: personas.id, avatarKey: personas.avatarKey });

  if (!deleted) {
    return json({ error: "Persona not found." }, 404);
  }

  if (deleted.avatarKey) {
    await utapi.deleteFiles(deleted.avatarKey).catch(() => undefined);
  }

  return json({ ok: true });
}
