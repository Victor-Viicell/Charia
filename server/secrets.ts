import { eq } from "drizzle-orm";
import { z } from "zod";

import { auth } from "./auth.js";
import { db } from "./db/drizzle.js";
import { userSecrets, type UserSecretsRow } from "./db/schema.js";
import { json, readJson } from "./http.js";

export type SecretProvider = "deepseek" | "openrouter";

export interface ProviderSecretStatus {
  configured: boolean;
  /** Last four characters of the saved key, safe to show back to its owner. */
  last4: string;
  /** True when no personal key is saved but the server env key is available. */
  managed: boolean;
}

/**
 * Platform provider keys live only in the server environment (Vercel env
 * vars). They are never bundled into the frontend or Tauri binaries.
 */
export function getPlatformProviderKey(
  provider: SecretProvider,
): string | null {
  const raw =
    provider === "deepseek"
      ? process.env.DEEPSEEK_API_KEY
      : process.env.OPENROUTER_API_KEY;
  const value = raw?.trim();
  return value ? value : null;
}

export interface ProviderSecrets {
  deepseek: ProviderSecretStatus;
  openrouter: ProviderSecretStatus;
  updatedAt: number | null;
}

async function currentUserId(request: Request): Promise<string | null> {
  const session = await auth.api.getSession({ headers: request.headers });
  return session?.user?.id ?? null;
}

function statusOf(
  key: string | null | undefined,
  provider: SecretProvider,
): ProviderSecretStatus {
  const value = key?.trim() ?? "";
  if (value.length > 0) {
    return { configured: true, last4: value.slice(-4), managed: false };
  }
  const platform = getPlatformProviderKey(provider);
  return {
    configured: Boolean(platform),
    last4: "",
    managed: Boolean(platform),
  };
}

function toProviderSecrets(row: UserSecretsRow | undefined): ProviderSecrets {
  return {
    deepseek: statusOf(row?.deepseekKey, "deepseek"),
    openrouter: statusOf(row?.openrouterKey, "openrouter"),
    updatedAt: row?.updatedAt?.getTime() ?? null,
  };
}

async function rowFor(userId: string): Promise<UserSecretsRow | undefined> {
  const [row] = await db
    .select()
    .from(userSecrets)
    .where(eq(userSecrets.userId, userId))
    .limit(1);
  return row;
}

/** `GET /api/secrets` — which provider keys are configured for this account. */
export async function getSecrets(request: Request): Promise<Response> {
  const userId = await currentUserId(request);
  if (!userId) return json({ error: "Sign in to manage your secrets." }, 401);

  const row = await rowFor(userId);
  return json({ secrets: toProviderSecrets(row) });
}

const keyValueSchema = z
  .union([z.string().trim().min(1).max(400), z.null()])
  .optional();

const secretsPatchSchema = z.object({
  deepseek: keyValueSchema,
  openrouter: keyValueSchema,
});

/**
 * `PATCH /api/secrets` — set or clear the reader's own provider API keys.
 * Omitted providers stay untouched; `null` removes the saved key.
 */
export async function updateSecrets(request: Request): Promise<Response> {
  const userId = await currentUserId(request);
  if (!userId) return json({ error: "Sign in to manage your secrets." }, 401);

  const parsed = secretsPatchSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return json(
      { error: parsed.error.issues[0]?.message ?? "Invalid secrets." },
      400,
    );
  }

  const existing = await rowFor(userId);
  const updateDeepseek = parsed.data.deepseek !== undefined;
  const updateOpenrouter = parsed.data.openrouter !== undefined;
  if (!updateDeepseek && !updateOpenrouter) {
    return json({ secrets: toProviderSecrets(existing) });
  }

  const deepseekKey = updateDeepseek
    ? parsed.data.deepseek
    : (existing?.deepseekKey ?? null);
  const openrouterKey = updateOpenrouter
    ? parsed.data.openrouter
    : (existing?.openrouterKey ?? null);

  let saved: UserSecretsRow | undefined;
  if (existing) {
    [saved] = await db
      .update(userSecrets)
      .set({ deepseekKey, openrouterKey, updatedAt: new Date() })
      .where(eq(userSecrets.userId, userId))
      .returning();
  } else {
    [saved] = await db
      .insert(userSecrets)
      .values({
        userId,
        deepseekKey,
        openrouterKey,
        updatedAt: new Date(),
      })
      .returning();
  }

  if (!saved) {
    return json({ error: "Could not save the secrets. Try again." }, 500);
  }
  return json({ secrets: toProviderSecrets(saved) });
}

/**
 * Server-side lookup for generation providers; never expose this over HTTP.
 * A user's own key wins (BYOK); otherwise the platform env key is used.
 */
export async function getUserProviderKey(
  userId: string,
  provider: SecretProvider,
): Promise<string | null> {
  const row = await rowFor(userId);
  const key =
    provider === "deepseek" ? row?.deepseekKey : row?.openrouterKey;
  const own = key?.trim();
  if (own) return own;
  return getPlatformProviderKey(provider);
}
