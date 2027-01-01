import type { LorebookSettings, Visibility } from "./schemas";

/**
 * Tiny IndexedDB wrapper used to persist the in-progress bot form (including
 * the locally-resized avatar `File`) between visits. Nothing here touches the
 * network — the file only leaves the browser when the user publishes.
 */

const DB_NAME = "charia";
const STORE = "drafts";
const VERSION = 1;
const BOT_KEY = "bot";
const LOREBOOK_KEY = "lorebook";

/** Public lorebook details saved with a bot draft while the user writes. */
export interface BotDraftLorebook {
  /** Internal id used when submitting. */
  id: string;
  /** Public slug shown as the lorebook's ID. */
  slug: string;
  name: string;
  avatarUrl: string | null;
  entryCount?: number;
  nsfw?: boolean;
}

export interface BotDraftFields {
  name: string;
  tagline: string;
  creatorNote: string;
  inChatName: string;
  tags: string[];
  visibility: Visibility;
  anonymous: boolean;
  nsfw: boolean;
  description: string;
  templateId: string;
  scenario: string;
  languages: string[];
  /** Greeting drafts per language, keyed by language. */
  greetings: Record<string, { id: string; text: string; label: string }[]>;
  /** Default greeting id per language. */
  defaultGreetingIds: Record<string, string>;
  activeLanguage: string;
  behavior: Record<string, string>;
  customInstruction: string;
  postHistoryInstruction?: string;
  /** Legacy single linked lorebook draft, kept so old drafts still restore. */
  lorebook?: BotDraftLorebook | null;
  /** Linked lorebook drafts, in order. */
  lorebooks?: BotDraftLorebook[];
}

export interface BotDraft {
  fields: BotDraftFields;
  /** The resized WebP, kept locally until publish. */
  avatar: File | null;
  updatedAt: number;
}

/** A lorebook entry while it is being edited in the draft. */
export interface LorebookEntryDraftData {
  /** Stable key so editing/reordering keeps the right field focused. */
  id: string;
  title: string;
  /** Comma-separated keywords, kept as typed in the UI. */
  keywords: string;
  /** Comma-separated secondary keywords. */
  secondaryKeywords: string;
  content: string;
  enabled: boolean;
  insertionOrder: number;
  caseSensitive: boolean;
  priority: number;
  selective: boolean;
  selectiveLogic: "and" | "not";
  constant: boolean;
  probability: number;
}

export interface LorebookDraftFields {
  name: string;
  summary: string;
  creatorNote: string;
  tags: string[];
  languages: string[];
  visibility: Visibility;
  anonymous: boolean;
  nsfw: boolean;
  settings: LorebookSettings;
  entries: LorebookEntryDraftData[];
}

export interface LorebookDraft {
  fields: LorebookDraftFields;
  avatar: File | null;
  updatedAt: number;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB is not available."));
      return;
    }
    const request = indexedDB.open(DB_NAME, VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error("Could not open IndexedDB."));
  });
}

function run<T>(
  mode: IDBTransactionMode,
  op: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE, mode);
        const request = op(tx.objectStore(STORE));
        let result: T;
        request.onsuccess = () => {
          result = request.result;
        };
        tx.oncomplete = () => {
          db.close();
          resolve(result);
        };
        tx.onerror = () => {
          db.close();
          reject(tx.error ?? new Error("IndexedDB transaction failed."));
        };
        tx.onabort = () => {
          db.close();
          reject(tx.error ?? new Error("IndexedDB transaction aborted."));
        };
      }),
  );
}

export async function saveBotDraft(
  draft: Pick<BotDraft, "fields" | "avatar">,
): Promise<void> {
  const record: BotDraft = { ...draft, updatedAt: Date.now() };
  await run("readwrite", (store) => store.put(record, BOT_KEY));
}

export async function loadBotDraft(): Promise<BotDraft | null> {
  const record = await run<BotDraft | undefined>("readonly", (store) =>
    store.get(BOT_KEY),
  );
  return record ?? null;
}

export async function clearBotDraft(): Promise<void> {
  await run("readwrite", (store) => store.delete(BOT_KEY));
}

export async function saveLorebookDraft(
  draft: Pick<LorebookDraft, "fields" | "avatar">,
): Promise<void> {
  const record: LorebookDraft = { ...draft, updatedAt: Date.now() };
  await run("readwrite", (store) => store.put(record, LOREBOOK_KEY));
}

export async function loadLorebookDraft(): Promise<LorebookDraft | null> {
  const record = await run<LorebookDraft | undefined>("readonly", (store) =>
    store.get(LOREBOOK_KEY),
  );
  return record ?? null;
}

export async function clearLorebookDraft(): Promise<void> {
  await run("readwrite", (store) => store.delete(LOREBOOK_KEY));
}
