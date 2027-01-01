export type ByokProvider = "deepseek" | "openrouter";

export interface ByokSettings {
  provider: ByokProvider;
  key: string;
  maxContext: number;
  maxTokens: number;
  /** False keeps the saved key but routes requests through Charia's plan. */
  useOwnKey: boolean;
}

export const BYOK_MAX_CONTEXT = 128_000;
export const BYOK_MAX_TOKENS = 4_096;
export const BYOK_DEFAULT_CONTEXT = 32_768;
export const BYOK_DEFAULT_TOKENS = 1_024;
export const BYOK_DEFAULT_USE_OWN_KEY = true;

const STORE_KEY = "byok-v1";
const CLIENT_NAME = "charia-byok";
const WEB_SESSION_KEY = "charia-byok-settings";
const VAULT_PASSWORD_KEY = "charia-byok-vault-password";

let cached: ByokSettings | null = null;
let hasLoaded = false;
let loading: Promise<ByokSettings | null> | null = null;

function isTauriRuntime(): boolean {
  return (
    typeof window !== "undefined" &&
    ("__TAURI_INTERNALS__" in window || "__TAURI__" in window)
  );
}

function clamp(value: unknown, fallback: number, min: number, max: number) {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

function normalizeSettings(raw: unknown): ByokSettings | null {
  if (!raw || typeof raw !== "object") return null;
  const record = raw as Record<string, unknown>;
  const key = typeof record.key === "string" ? record.key.trim() : "";
  const provider: ByokProvider | null =
    record.provider === "deepseek" || record.provider === "openrouter"
      ? record.provider
      : null;
  if (!key || !provider) return null;
  return {
    provider,
    key,
    maxContext: clamp(
      record.maxContext,
      BYOK_DEFAULT_CONTEXT,
      1_024,
      BYOK_MAX_CONTEXT,
    ),
    maxTokens: clamp(
      record.maxTokens,
      BYOK_DEFAULT_TOKENS,
      64,
      BYOK_MAX_TOKENS,
    ),
    // Settings saved before the toggle existed always used the key.
    useOwnKey: record.useOwnKey !== false,
  };
}

function deviceVaultPassword(): string {
  const existing = window.localStorage.getItem(VAULT_PASSWORD_KEY);
  if (existing) return existing;
  const bytes = new Uint8Array(32);
  window.crypto.getRandomValues(bytes);
  const password = Array.from(bytes, (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  window.localStorage.setItem(VAULT_PASSWORD_KEY, password);
  return password;
}

async function openStrongholdStore() {
  const [{ Stronghold }, { appDataDir, join }] = await Promise.all([
    import("@tauri-apps/plugin-stronghold"),
    import("@tauri-apps/api/path"),
  ]);
  const vaultPath = await join(await appDataDir(), "byok.hold");
  const stronghold = await Stronghold.load(vaultPath, deviceVaultPassword());
  let client;
  try {
    client = await stronghold.loadClient(CLIENT_NAME);
  } catch {
    client = await stronghold.createClient(CLIENT_NAME);
  }
  return { stronghold, store: client.getStore() };
}

async function loadTauri(): Promise<ByokSettings | null> {
  try {
    const { store } = await openStrongholdStore();
    const data = await store.get(STORE_KEY);
    if (!data || data.length === 0) return null;
    const decoded = new TextDecoder().decode(new Uint8Array(data));
    return normalizeSettings(JSON.parse(decoded));
  } catch {
    return null;
  }
}

async function saveTauri(next: ByokSettings): Promise<void> {
  const { stronghold, store } = await openStrongholdStore();
  const data = Array.from(
    new TextEncoder().encode(JSON.stringify(next)),
  );
  await store.insert(STORE_KEY, data);
  await stronghold.save();
}

async function clearTauri(): Promise<void> {
  try {
    const { stronghold, store } = await openStrongholdStore();
    await store.remove(STORE_KEY);
    await stronghold.save();
  } catch {
    // Nothing stored yet.
  }
}

function loadWeb(): ByokSettings | null {
  try {
    const raw = window.sessionStorage.getItem(WEB_SESSION_KEY);
    return raw ? normalizeSettings(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

function saveWeb(next: ByokSettings): void {
  try {
    window.sessionStorage.setItem(WEB_SESSION_KEY, JSON.stringify(next));
  } catch {
    // Storage unavailable: keep the key in memory for this session.
  }
}

function clearWeb(): void {
  try {
    window.sessionStorage.removeItem(WEB_SESSION_KEY);
  } catch {
    // Ignore.
  }
}

/** Load the saved BYOK settings (Stronghold on Tauri, session storage on web). */
export async function loadByok(): Promise<ByokSettings | null> {
  if (hasLoaded) return cached;
  if (!loading) {
    loading = (async () => {
      const value = isTauriRuntime() ? await loadTauri() : loadWeb();
      cached = value;
      hasLoaded = true;
      return value;
    })();
  }
  return loading;
}

export function byokSettings(): ByokSettings | null {
  return cached;
}

/**
 * Read at call time (not reactive): the API headers are built once per request
 * and several requests start inside effect callbacks, where a live signal read
 * would be untracked.
 */
export function byokConfigured(): boolean {
  return Boolean(cached?.key.trim()) && cached?.useOwnKey !== false;
}

export async function saveByok(input: ByokSettings): Promise<ByokSettings> {
  const next = normalizeSettings(input);
  if (!next) throw new Error("Choose a provider and paste a valid API key.");
  if (isTauriRuntime()) {
    await saveTauri(next);
  } else {
    saveWeb(next);
  }
  cached = next;
  hasLoaded = true;
  return next;
}

export async function clearByok(): Promise<void> {
  if (isTauriRuntime()) {
    await clearTauri();
  } else {
    clearWeb();
  }
  cached = null;
  hasLoaded = true;
}

/** Per-request headers for the Vercel API. Never logged or persisted server-side. */
export function byokRequestHeaders(): Record<string, string> {
  const current = cached;
  if (!current?.key.trim() || current.useOwnKey === false) return {};
  return {
    "x-byok-provider": current.provider,
    "x-byok-key": current.key.trim(),
    "x-byok-max-context": String(current.maxContext),
    "x-byok-max-tokens": String(current.maxTokens),
  };
}

if (typeof window !== "undefined") {
  void loadByok();
}
