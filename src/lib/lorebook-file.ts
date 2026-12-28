import { z } from "zod";

import {
  DEFAULT_LOREBOOK_SETTINGS,
  lorebookFormSchema,
  type LorebookFormValues,
} from "./schemas";
import { slugify } from "./utils";

/**
 * The portable lorebook definition file. A versioned JSON envelope around the
 * same fields the create form submits, so a lorebook can be shared, diffed, and
 * re-imported. Text-only: avatars stay local and are uploaded separately.
 */

export const LOREBOOK_FILE_FORMAT = "charia.lorebook";
export const LOREBOOK_FILE_VERSION = 1;
export const LOREBOOK_FILE_EXTENSION = ".charia.json";

const lorebookFileSchema = z.object({
  format: z.literal(LOREBOOK_FILE_FORMAT),
  version: z.literal(LOREBOOK_FILE_VERSION),
  /** ISO timestamp of when the file was written. */
  exportedAt: z.string().optional(),
  lorebook: lorebookFormSchema,
});

export type LorebookFile = z.infer<typeof lorebookFileSchema>;

export type LorebookFileSource = "charia" | "sillytavern";

export interface ParsedLorebookFile {
  lorebook: LorebookFormValues;
  source: LorebookFileSource;
}

/** Wrap canonical lorebook values in the portable file envelope. */
export function buildLorebookFile(
  values: LorebookFormValues,
  exportedAt: Date = new Date(),
): LorebookFile {
  return {
    format: LOREBOOK_FILE_FORMAT,
    version: LOREBOOK_FILE_VERSION,
    exportedAt: exportedAt.toISOString(),
    lorebook: values,
  };
}

/** Pretty-printed JSON text for a lorebook file, ready to download. */
export function serializeLorebookFile(values: LorebookFormValues): string {
  return `${JSON.stringify(buildLorebookFile(values), null, 2)}\n`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function int(value: unknown, fallback: number): number {
  const parsed = typeof value === "number" ? value : Number.parseInt(String(value ?? ""), 10);
  return Number.isFinite(parsed) ? Math.trunc(parsed) : fallback;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function clip(value: string, max: number): string {
  const trimmed = value.trim();
  return trimmed.length > max ? trimmed.slice(0, max).trimEnd() : trimmed;
}

function keywordList(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value
      .map((item) => (typeof item === "string" ? item.trim() : ""))
      .filter(Boolean);
  }
  if (typeof value === "string") {
    return value
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
  }
  return [];
}

function entrySource(value: unknown): Record<string, unknown> | null {
  if (!isRecord(value)) return null;
  if (isRecord(value.extensions) && !("content" in value) && !("key" in value)) {
    return { ...value, ...value.extensions };
  }
  return value;
}

/** Convert a SillyTavern World Info / character book file into lorebook form values. */
function parseSillyTavernLorebook(json: unknown): LorebookFormValues | null {
  if (!isRecord(json)) return null;
  let book: Record<string, unknown> | null = null;
  if (isRecord(json.character_book)) {
    book = json.character_book;
  } else if (isRecord(json.data) && isRecord(json.data.character_book)) {
    book = json.data.character_book;
  } else if (Array.isArray(json.entries) || isRecord(json.entries)) {
    book = json;
  }
  if (!book || (!Array.isArray(book.entries) && !isRecord(book.entries))) {
    return null;
  }

  const rawEntries = Array.isArray(book.entries)
    ? book.entries
    : Object.values(book.entries);
  const entries = rawEntries
    .map((raw, index) => {
      const entry = entrySource(raw);
      if (!entry) return null;
      const extensions = isRecord(entry.extensions) ? entry.extensions : {};
      const content = clip(
        text(entry.content) || text(entry.text),
        8000,
      );
      if (!content) return null;
      const order = clamp(int(entry.insertion_order ?? entry.order, 100), 0, 1000);
      const probability = clamp(
        int(entry.probability ?? extensions.probability, 100),
        0,
        100,
      );
      const logicValue =
        entry.selectiveLogic ??
        entry.selective_logic ??
        extensions.selectiveLogic ??
        0;
      const selectiveLogic =
        logicValue === 1 ||
        logicValue === 2 ||
        logicValue === "not" ||
        logicValue === "not_all" ||
        logicValue === "not_any"
          ? ("not" as const)
          : ("and" as const);
      const enabled =
        entry.enabled !== undefined ? Boolean(entry.enabled) : !Boolean(entry.disable);
      return {
        title: clip(
          text(entry.comment) ||
            text(entry.name) ||
            text(entry.title) ||
            `Entry ${index + 1}`,
          120,
        ),
        keywords: keywordList(entry.key ?? entry.keys).slice(0, 50),
        secondaryKeywords: keywordList(
          entry.keysecondary ?? entry.secondary_keys ?? entry.secondaryKeys,
        ).slice(0, 50),
        content,
        enabled,
        insertionOrder: order,
        caseSensitive: Boolean(
          entry.caseSensitive ??
            entry.case_sensitive ??
            extensions.case_sensitive ??
            false,
        ),
        priority: clamp(int(entry.priority ?? order, 100), 0, 1000),
        selective: Boolean(entry.selective ?? false),
        selectiveLogic,
        constant: Boolean(entry.constant ?? false),
        probability,
      };
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

  if (entries.length === 0) {
    throw new Error("That lorebook has no entries with content.");
  }

  const settings = {
    scanDepth: clamp(int(book.scan_depth ?? book.scanDepth, DEFAULT_LOREBOOK_SETTINGS.scanDepth), 0, 100),
    tokenBudget: clamp(
      int(book.token_budget ?? book.tokenBudget, DEFAULT_LOREBOOK_SETTINGS.tokenBudget),
      1,
      100_000,
    ),
    recursive: Boolean(book.recursive_scanning ?? book.recursive ?? false),
  };
  const tags = keywordList(book.tags ?? json.tags).slice(0, 50);

  const candidate = {
    name: clip(text(book.name) || text(json.name) || "Imported lorebook", 80),
    summary: clip(text(book.description) || text(book.summary), 200),
    creatorNote: clip(
      text(book.creator_notes) || text(book.creatorNote),
      1000,
    ),
    tags,
    languages: ["English"],
    visibility: "public" as const,
    anonymous: false,
    nsfw: tags.some((tag) => tag.toLowerCase() === "nsfw"),
    settings,
    entries,
  };
  const parsed = lorebookFormSchema.safeParse(candidate);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new Error(
      issue
        ? `Invalid SillyTavern lorebook at “${issue.path.join(".")}”: ${issue.message}`
        : "Invalid SillyTavern lorebook.",
    );
  }
  return parsed.data;
}

/**
 * Parse and validate a lorebook file's contents. Accepts Charia's own
 * `.charia.json` files and SillyTavern World Info / V2 character book files.
 * Throws an `Error` with a readable message when the JSON or the definition is
 * invalid.
 */
export function parseLorebookFile(textValue: string): ParsedLorebookFile {
  let json: unknown;
  try {
    json = JSON.parse(textValue);
  } catch {
    throw new Error("That file isn't valid JSON.");
  }

  if (isRecord(json) && json.format === LOREBOOK_FILE_FORMAT) {
    const result = lorebookFileSchema.safeParse(json);
    if (!result.success) {
      const issue = result.error.issues[0];
      const path = issue?.path.join(".");
      const detail = issue?.message ?? "The lorebook definition is incomplete.";
      throw new Error(
        path
          ? `Invalid lorebook file at “${path}”: ${detail}`
          : `Invalid lorebook file: ${detail}`,
      );
    }
    return { lorebook: result.data.lorebook, source: "charia" };
  }

  const imported = parseSillyTavernLorebook(json);
  if (imported) return { lorebook: imported, source: "sillytavern" };

  throw new Error(
    "That file isn't a Charia lorebook file or a SillyTavern World Info file.",
  );
}

/** Filename for a lorebook export, e.g. `aetheria-atlas.charia.json`. */
export function lorebookFileName(name: string): string {
  return `${slugify(name || "lorebook")}${LOREBOOK_FILE_EXTENSION}`;
}

/** Trigger a browser download of the lorebook file for the given values. */
export function downloadLorebookFile(values: LorebookFormValues): void {
  const blob = new Blob([serializeLorebookFile(values)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = lorebookFileName(values.name);
  anchor.click();
  URL.revokeObjectURL(url);
}
