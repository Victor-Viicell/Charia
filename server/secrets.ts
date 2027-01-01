import { auth } from "./auth.js";
import { json } from "./http.js";

export type SecretProvider = "deepseek" | "openrouter";

export interface ProviderSecretStatus {
  configured: boolean;
  /** Last four characters of a user's own key, if any (legacy). */
  last4: string;
  /** True when the server env key covers this provider. */
  managed: boolean;
}

export interface ProviderSecrets {
  deepseek: ProviderSecretStatus;
  openrouter: ProviderSecretStatus;
  updatedAt: number | null;
}

/** Server-only platform keys (Vercel env vars); never exposed to clients. */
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

function statusFor(provider: SecretProvider): ProviderSecretStatus {
  const platform = getPlatformProviderKey(provider);
  return {
    configured: Boolean(platform),
    last4: "",
    managed: Boolean(platform),
  };
}

async function currentUserId(request: Request): Promise<string | null> {
  const session = await auth.api.getSession({ headers: request.headers });
  return session?.user?.id ?? null;
}

/** `GET /api/secrets` — which platform providers are available. */
export async function getSecrets(request: Request): Promise<Response> {
  const userId = await currentUserId(request);
  if (!userId) return json({ error: "Sign in to view AI providers." }, 401);
  return json({
    secrets: {
      deepseek: statusFor("deepseek"),
      openrouter: statusFor("openrouter"),
      updatedAt: null,
    } satisfies ProviderSecrets,
  });
}

/**
 * `PATCH /api/secrets` — retired. Personal keys are now stored on the device
 * and forwarded per-request (BYOK), never persisted in Turso.
 */
export async function updateSecrets(request: Request): Promise<Response> {
  const userId = await currentUserId(request);
  if (!userId) return json({ error: "Sign in to manage AI providers." }, 401);
  return json(
    {
      error:
        "Personal API keys are now stored on your device. Use BYOK settings to save one locally.",
    },
    400,
  );
}

/**
 * Server-side provider lookup for hosted generation. Uses the platform env
 * key only; personal BYOK keys arrive via request headers instead.
 */
export async function getUserProviderKey(
  _userId: string,
  provider: SecretProvider,
): Promise<string | null> {
  return getPlatformProviderKey(provider);
}
