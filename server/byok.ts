/**
 * Request-scoped BYOK (Bring Your Own Key) headers.
 *
 * Keys arrive per-request from the client device (Tauri Stronghold / OS
 * keychain / browser session storage). They are never persisted, logged, or
 * written to Turso. Hosted platform keys remain in server env vars only.
 */
export type ByokProviderId = "deepseek" | "openrouter";

export interface ByokRequestContext {
  provider: ByokProviderId;
  key: string;
  /** User-selected context ceiling, clamped to the BYOK maximum. */
  maxContext: number;
  /** User-selected reply length, clamped to the BYOK maximum. */
  maxTokens: number;
}

export const BYOK_MAX_CONTEXT = 128_000;
export const BYOK_MAX_TOKENS = 4_096;
const BYOK_MIN_CONTEXT = 1_024;
const BYOK_MIN_TOKENS = 64;

function clampInt(
  raw: string | null,
  fallback: number,
  min: number,
  max: number,
): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

export function readByokRequest(request: Request): ByokRequestContext | null {
  const key = request.headers.get("x-byok-key")?.trim() ?? "";
  if (!key || key.length > 400) return null;
  const providerRaw = request.headers.get("x-byok-provider")?.trim().toLowerCase();
  const provider: ByokProviderId | null =
    providerRaw === "deepseek" || providerRaw === "openrouter"
      ? providerRaw
      : null;
  if (!provider) return null;

  return {
    provider,
    key,
    maxContext: clampInt(
      request.headers.get("x-byok-max-context"),
      BYOK_MAX_CONTEXT,
      BYOK_MIN_CONTEXT,
      BYOK_MAX_CONTEXT,
    ),
    maxTokens: clampInt(
      request.headers.get("x-byok-max-tokens"),
      BYOK_MAX_TOKENS,
      BYOK_MIN_TOKENS,
      BYOK_MAX_TOKENS,
    ),
  };
}
