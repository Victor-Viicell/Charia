import { eq } from "drizzle-orm";
import { z } from "zod";

import {
  DEFAULT_PERSONA_BEHAVIOR,
  behaviorSchema,
  normalizeBehavior,
  type BehaviorSettings,
} from "../src/lib/behavior.js";
import { auth } from "./auth.js";
import { db } from "./db/drizzle.js";
import { personaDefaults } from "./db/schema.js";
import { json, readJson } from "./http.js";

export interface PersonaDefaults {
  behavior: BehaviorSettings;
  customInstruction: string;
}

const personaDefaultsSchema = z.object({
  behavior: behaviorSchema.optional(),
  customInstruction: z
    .string()
    .trim()
    .max(4_000, "Keep the custom instruction under 4,000 characters.")
    .optional(),
});

async function currentUserId(request: Request): Promise<string | null> {
  const session = await auth.api.getSession({ headers: request.headers });
  return session?.user?.id ?? null;
}

/** Behavior defaults for the account (used with no persona and copied to new ones). */
export async function loadPersonaDefaults(
  userId: string,
): Promise<PersonaDefaults> {
  const [row] = await db
    .select()
    .from(personaDefaults)
    .where(eq(personaDefaults.userId, userId))
    .limit(1);
  return {
    behavior: normalizeBehavior(row?.behavior, DEFAULT_PERSONA_BEHAVIOR),
    customInstruction: row?.customInstruction ?? "",
  };
}

/** `GET /api/persona-defaults` — the signed-in user's no-persona behavior. */
export async function getPersonaDefaults(request: Request): Promise<Response> {
  const userId = await currentUserId(request);
  if (!userId) {
    return json({ error: "Sign in to view persona defaults." }, 401);
  }
  return json({ defaults: await loadPersonaDefaults(userId) });
}

/** `PATCH /api/persona-defaults` — update the no-persona behavior settings. */
export async function updatePersonaDefaults(
  request: Request,
): Promise<Response> {
  const userId = await currentUserId(request);
  if (!userId) {
    return json({ error: "Sign in to edit persona defaults." }, 401);
  }

  const parsed = personaDefaultsSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return json(
      {
        error: parsed.error.issues[0]?.message ?? "Invalid persona defaults.",
        issues: parsed.error.issues,
      },
      400,
    );
  }

  const existing = await loadPersonaDefaults(userId);
  const next: PersonaDefaults = {
    behavior:
      parsed.data.behavior !== undefined
        ? normalizeBehavior(parsed.data.behavior, DEFAULT_PERSONA_BEHAVIOR)
        : existing.behavior,
    customInstruction:
      parsed.data.customInstruction !== undefined
        ? parsed.data.customInstruction
        : existing.customInstruction,
  };
  const now = new Date();
  await db
    .insert(personaDefaults)
    .values({
      userId,
      behavior: next.behavior,
      customInstruction: next.customInstruction,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: personaDefaults.userId,
      set: {
        behavior: next.behavior,
        customInstruction: next.customInstruction,
        updatedAt: now,
      },
    });

  return json({ defaults: next });
}
