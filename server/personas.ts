import { and, asc, eq, inArray, ne, or } from "drizzle-orm";

import {
  DEFAULT_PERSONA_BEHAVIOR,
  normalizeBehavior,
} from "../src/lib/behavior.js";
import { getInkTierConfig } from "../src/lib/ink.js";
import { personaFormSchema } from "../src/lib/schemas.js";
import { auth } from "./auth.js";
import { db } from "./db/drizzle.js";
import {
  chatSessions,
  lorebooks,
  personas,
  type LorebookRow,
  type PersonaRow,
} from "./db/schema.js";
import { json, readJson } from "./http.js";
import { getInkStateForUser } from "./ink.js";
import { loadPersonaDefaults } from "./persona-defaults.js";
import { utapi } from "./uploadthing.js";

interface PersonaLinkedLorebook {
  id: string;
  slug: string;
  name: string;
  avatarUrl: string | null;
  entryCount: number;
  nsfw: boolean;
}

function summarizeLorebook(book: LorebookRow): PersonaLinkedLorebook {
  return {
    id: book.id,
    slug: book.slug,
    name: book.name,
    avatarUrl: book.avatarUrl ?? null,
    entryCount: book.entries?.length ?? 0,
    nsfw: book.nsfw,
  };
}

function toPersona(row: PersonaRow, linked: PersonaLinkedLorebook[]) {
  return {
    id: row.id,
    name: row.name,
    inChatName: row.inChatName ?? "",
    description: row.description,
    avatarUrl: row.avatarUrl ?? null,
    isDefault: Boolean(row.isDefault),
    lorebookIds: row.lorebookIds ?? [],
    lorebooks: linked,
    behavior: normalizeBehavior(row.behavior, DEFAULT_PERSONA_BEHAVIOR),
    customInstruction: row.customInstruction ?? "",
  };
}

/** Order stored lorebook IDs and drop ones that no longer exist. */
async function loadLinkedLorebooks(
  ids: string[],
): Promise<PersonaLinkedLorebook[]> {
  const unique = [...new Set((ids ?? []).filter(Boolean))];
  if (unique.length === 0) return [];
  const rows = await db
    .select()
    .from(lorebooks)
    .where(inArray(lorebooks.id, unique));
  const byId = new Map(rows.map((book) => [book.id, book]));
  const linked: PersonaLinkedLorebook[] = [];
  for (const id of unique) {
    const book = byId.get(id);
    if (book) linked.push(summarizeLorebook(book));
  }
  return linked;
}

/** Resolve pasted public IDs (or internal IDs) to accessible lorebooks. */
async function resolveLorebookLinks(
  requested: string[] | undefined,
  ownerId: string,
): Promise<
  { ids: string[]; linked: PersonaLinkedLorebook[] } | { error: string }
> {
  const unique = [...new Set((requested ?? []).filter(Boolean))].slice(0, 20);
  const ids: string[] = [];
  const linked: PersonaLinkedLorebook[] = [];
  for (const raw of unique) {
    const [book] = await db
      .select()
      .from(lorebooks)
      .where(or(eq(lorebooks.id, raw), eq(lorebooks.slug, raw)))
      .limit(1);
    if (!book || (book.visibility === "private" && book.ownerId !== ownerId)) {
      return {
        error: "Lorebook not found. Check its ID and try again.",
      };
    }
    if (ids.includes(book.id)) continue;
    ids.push(book.id);
    linked.push(summarizeLorebook(book));
  }
  return { ids, linked };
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

  const allIds = [
    ...new Set(rows.flatMap((row) => row.lorebookIds ?? []).filter(Boolean)),
  ];
  const bookRows =
    allIds.length > 0
      ? await db
          .select()
          .from(lorebooks)
          .where(inArray(lorebooks.id, allIds))
      : [];
  const byId = new Map(bookRows.map((book) => [book.id, book]));

  return json({
    personas: rows.map((row) =>
      toPersona(
        row,
        (row.lorebookIds ?? [])
          .map((id) => byId.get(id))
          .filter((book): book is LorebookRow => Boolean(book))
          .map(summarizeLorebook),
      ),
    ),
  });
}

/** `POST /api/personas` — create a persona for the signed-in user. */
export async function createPersona(request: Request): Promise<Response> {
  const userId = await currentUserId(request);
  if (!userId) {
    return json({ error: "Sign in to create a persona." }, 401);
  }

  const inkState = await getInkStateForUser(userId);
  if (!inkState) return json({ error: "Account not found." }, 404);
  const tier = getInkTierConfig(inkState.tier);
  if (tier.maxPersonas !== null) {
    const existing = await db
      .select({ id: personas.id })
      .from(personas)
      .where(eq(personas.userId, userId));
    if (existing.length >= tier.maxPersonas) {
      return json(
        {
          error: `Your ${tier.name} plan allows up to ${tier.maxPersonas} personas. Upgrade to add more.`,
          code: "persona_limit_reached",
          limit: tier.maxPersonas,
        },
        403,
      );
    }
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

  const resolved = await resolveLorebookLinks(
    parsed.data.lorebookIds,
    userId,
  );
  if ("error" in resolved) {
    return json({ error: resolved.error }, 400);
  }

  // New personas start from the account's no-persona behavior settings.
  const defaults = await loadPersonaDefaults(userId);
  const now = new Date();
  const row: PersonaRow = {
    id: crypto.randomUUID(),
    userId,
    name: parsed.data.name,
    inChatName: parsed.data.inChatName ?? "",
    description: parsed.data.description,
    avatarUrl: parsed.data.avatarUrl ?? null,
    avatarKey: parsed.data.avatarKey ?? null,
    isDefault: Boolean(parsed.data.isDefault),
    lorebookIds: resolved.ids,
    behavior:
      parsed.data.behavior !== undefined
        ? normalizeBehavior(parsed.data.behavior, DEFAULT_PERSONA_BEHAVIOR)
        : defaults.behavior,
    customInstruction:
      parsed.data.customInstruction !== undefined
        ? parsed.data.customInstruction
        : defaults.customInstruction,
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

  return json({ persona: toPersona(row, resolved.linked) }, 201);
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
  // A changed URL without an explicit key drops the persona's old upload, while
  // an unchanged URL keeps owning its key. The account avatar is never stored
  // as a persona key, so it can never be deleted here.
  const avatarKey =
    parsed.data.avatarKey !== undefined
      ? parsed.data.avatarKey
      : avatarUrl !== existing.avatarUrl
        ? null
        : existing.avatarKey;
  const isDefault = parsed.data.isDefault ?? Boolean(existing.isDefault);

  let lorebookIds = existing.lorebookIds ?? [];
  let linked: PersonaLinkedLorebook[];
  if (parsed.data.lorebookIds !== undefined) {
    const resolved = await resolveLorebookLinks(
      parsed.data.lorebookIds,
      userId,
    );
    if ("error" in resolved) {
      return json({ error: resolved.error }, 400);
    }
    lorebookIds = resolved.ids;
    linked = resolved.linked;
  } else {
    linked = await loadLinkedLorebooks(lorebookIds);
  }

  const [updated] = await db
    .update(personas)
    .set({
      name: parsed.data.name,
      inChatName:
        parsed.data.inChatName !== undefined
          ? parsed.data.inChatName
          : (existing.inChatName ?? ""),
      description: parsed.data.description,
      avatarUrl,
      avatarKey,
      isDefault,
      lorebookIds,
      behavior:
        parsed.data.behavior !== undefined
          ? normalizeBehavior(parsed.data.behavior, DEFAULT_PERSONA_BEHAVIOR)
          : normalizeBehavior(existing.behavior, DEFAULT_PERSONA_BEHAVIOR),
      customInstruction:
        parsed.data.customInstruction !== undefined
          ? parsed.data.customInstruction
          : existing.customInstruction,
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

  return json({ persona: toPersona(updated, linked) });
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

  // Sessions may still point at the deleted persona; clear those references so
  // they fall back to the account name instead of holding a stale ID.
  const sessionRows = await db
    .select({ id: chatSessions.id, settings: chatSessions.settings })
    .from(chatSessions)
    .where(eq(chatSessions.userId, userId));
  for (const sessionRow of sessionRows) {
    if (sessionRow.settings?.personaId !== id) continue;
    const { personaId: _removed, ...rest } = sessionRow.settings;
    await db
      .update(chatSessions)
      .set({ settings: Object.keys(rest).length > 0 ? rest : null })
      .where(eq(chatSessions.id, sessionRow.id));
  }

  return json({ ok: true });
}
