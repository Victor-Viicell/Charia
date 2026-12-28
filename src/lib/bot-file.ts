import { z } from "zod";

import { DEFAULT_BEHAVIOR } from "./behavior";
import { botFormSchema, type BotFormValues } from "./schemas";
import { slugify } from "./utils";

/**
 * The portable bot definition file. This is the canonical, versioned exchange
 * format: a JSON document with a `format` marker, a schema version, and the
 * same fields the create form submits. It is deliberately text-only so it can
 * be shared, diffed, and re-imported — avatars stay local and are uploaded
 * separately.
 */

export const BOT_FILE_FORMAT = "charia.bot";
export const BOT_FILE_VERSION = 1;
export const BOT_FILE_EXTENSION = ".charia.json";

const botFileSchema = z.object({
  format: z.literal(BOT_FILE_FORMAT),
  version: z.literal(BOT_FILE_VERSION),
  /** ISO timestamp of when the file was written. */
  exportedAt: z.string().optional(),
  bot: botFormSchema,
});

export type BotFile = z.infer<typeof botFileSchema>;

export type BotFileSource = "charia" | "sillytavern";

export interface ParsedBotFile {
  bot: BotFormValues;
  source: BotFileSource;
}

/** Wrap canonical bot values in the portable file envelope. */
export function buildBotFile(
  values: BotFormValues,
  exportedAt: Date = new Date(),
): BotFile {
  return {
    format: BOT_FILE_FORMAT,
    version: BOT_FILE_VERSION,
    exportedAt: exportedAt.toISOString(),
    bot: values,
  };
}

/** Pretty-printed JSON text for a bot file, ready to download. */
export function serializeBotFile(values: BotFormValues): string {
  return `${JSON.stringify(buildBotFile(values), null, 2)}\n`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function textList(value: unknown): string[] {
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

function clip(value: string, max: number): string {
  const trimmed = value.trim();
  return trimmed.length > max ? trimmed.slice(0, max).trimEnd() : trimmed;
}

function cardData(value: unknown): Record<string, unknown> | null {
  if (!isRecord(value)) return null;
  // V2/V3 character cards wrap the definition in `data`.
  if (
    isRecord(value.data) &&
    (typeof value.spec === "string" ||
      "first_mes" in value.data ||
      "name" in value.data ||
      "description" in value.data)
  ) {
    return value.data;
  }
  // Legacy V1 cards keep the fields at the top level.
  if (
    typeof value.name === "string" ||
    typeof value.first_mes === "string" ||
    typeof value.description === "string"
  ) {
    return value;
  }
  return null;
}

/** Convert a SillyTavern character card (V1 or V2/V3) into bot form values. */
function parseSillyTavernBot(json: unknown): BotFormValues | null {
  const data = cardData(json);
  if (!data) return null;
  if (
    typeof data.name !== "string" &&
    typeof data.first_mes !== "string" &&
    typeof data.description !== "string"
  ) {
    return null;
  }

  const name = clip(text(data.name) || "Imported character", 80);
  const description = text(data.description).trim();
  const personality = text(data.personality).trim();
  const scenario = text(data.scenario).trim();
  const firstMes = text(data.first_mes).trim();
  const alternates = textList(data.alternate_greetings);
  const systemPrompt = text(data.system_prompt).trim();
  const postHistory = text(data.post_history_instructions).trim();
  const examples = text(data.mes_example).trim();
  const creatorNote = clip(
    text(data.creator_notes) || text(data.creator_note),
    4000,
  );
  const tags = textList(data.tags).slice(0, 50);

  const greetingTexts: string[] = [];
  const seen = new Set<string>();
  for (const candidate of [firstMes, ...alternates]) {
    const value = clip(candidate, 6000);
    if (!value || seen.has(value)) continue;
    seen.add(value);
    greetingTexts.push(value);
  }
  if (greetingTexts.length === 0) greetingTexts.push("…");

  const systemParts: string[] = [];
  if (personality) systemParts.push(`Personality:\n${personality}`);
  if (systemPrompt) systemParts.push(systemPrompt);
  if (examples) systemParts.push(`Example dialogue:\n${examples}`);
  const customInstruction = clip(systemParts.join("\n\n"), 6000);

  const candidate = {
    name,
    tagline: "",
    creatorNote,
    inChatName: "",
    tags,
    languages: ["English"],
    visibility: "public" as const,
    anonymous: false,
    nsfw: tags.some((tag) => tag.toLowerCase() === "nsfw"),
    description: description || personality || `${name} is ready to chat.`,
    scenario,
    greetings: {
      English: {
        greetings: greetingTexts.map((greeting) => ({
          text: greeting,
          label: "",
        })),
        default: 0,
      },
    },
    behavior: { ...DEFAULT_BEHAVIOR },
    customInstruction,
    postHistoryInstruction: clip(postHistory, 4000),
  };
  const parsed = botFormSchema.safeParse(candidate);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new Error(
      issue
        ? `Invalid SillyTavern card at “${issue.path.join(".")}”: ${issue.message}`
        : "Invalid SillyTavern character card.",
    );
  }
  return parsed.data;
}

/**
 * Parse and validate a bot file's contents. Accepts both Charia's own `.charia.json`
 * files and SillyTavern V2/V3 character cards. Throws an `Error` with a
 * readable message when the JSON or the bot definition is invalid.
 */
export function parseBotFile(textValue: string): ParsedBotFile {
  let json: unknown;
  try {
    json = JSON.parse(textValue);
  } catch {
    throw new Error("That file isn't valid JSON.");
  }

  if (isRecord(json) && json.format === BOT_FILE_FORMAT) {
    const result = botFileSchema.safeParse(json);
    if (!result.success) {
      const issue = result.error.issues[0];
      const path = issue?.path.join(".");
      const detail = issue?.message ?? "The bot definition is incomplete.";
      throw new Error(
        path
          ? `Invalid bot file at “${path}”: ${detail}`
          : `Invalid bot file: ${detail}`,
      );
    }
    return { bot: result.data.bot, source: "charia" };
  }

  const imported = parseSillyTavernBot(json);
  if (imported) return { bot: imported, source: "sillytavern" };

  throw new Error(
    "That file isn't a Charia bot file or a SillyTavern character card.",
  );
}

function decodeBase64Utf8(value: string): string | null {
  try {
    const binary = atob(value);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index);
    }
    return new TextDecoder().decode(bytes);
  } catch {
    return null;
  }
}

/** Read the embedded JSON card from a PNG's tEXt/iTXt `chara`/`ccv3` chunk. */
function pngCardText(buffer: ArrayBuffer): string | null {
  const bytes = new Uint8Array(buffer);
  const signature = [137, 80, 78, 71, 13, 10, 26, 10];
  if (bytes.length < 8 || signature.some((byte, index) => bytes[index] !== byte)) {
    return null;
  }
  const view = new DataView(buffer);
  let offset = 8;
  while (offset + 8 <= bytes.length) {
    const length = view.getUint32(offset);
    const type = String.fromCharCode(
      bytes[offset + 4],
      bytes[offset + 5],
      bytes[offset + 6],
      bytes[offset + 7],
    );
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > bytes.length) break;

    if (type === "tEXt" || type === "iTXt") {
      const data = bytes.subarray(dataStart, dataEnd);
      const zero = data.indexOf(0);
      if (zero > 0) {
        const keyword = String.fromCharCode(...data.subarray(0, zero)).toLowerCase();
        if (keyword === "chara" || keyword === "ccv3") {
          if (type === "tEXt") {
            const encoded = new TextDecoder().decode(data.subarray(zero + 1));
            const decoded = decodeBase64Utf8(encoded.trim());
            if (decoded) return decoded;
          } else {
            let cursor = zero + 1;
            const compressionFlag = data[cursor];
            cursor += 2;
            const languageEnd = data.indexOf(0, cursor);
            if (languageEnd >= 0) cursor = languageEnd + 1;
            const translatedEnd = data.indexOf(0, cursor);
            if (translatedEnd >= 0) cursor = translatedEnd + 1;
            if (compressionFlag === 0) {
              const encoded = new TextDecoder().decode(data.subarray(cursor));
              const decoded = decodeBase64Utf8(encoded.trim());
              if (decoded) return decoded;
            }
          }
        }
      }
    }
    offset = dataEnd + 4;
  }
  return null;
}

/** Parse a bot import from a JSON file or a SillyTavern PNG character card. */
export async function importBotFromFile(file: File): Promise<ParsedBotFile> {
  const lower = file.name.toLowerCase();
  if (file.type === "image/png" || lower.endsWith(".png")) {
    const decoded = pngCardText(await file.arrayBuffer());
    if (!decoded) {
      throw new Error(
        "That PNG doesn't contain a SillyTavern character card.",
      );
    }
    return parseBotFile(decoded);
  }
  return parseBotFile(await file.text());
}

/** Filename for a bot export, e.g. `aria-the-bard.charia.json`. */
export function botFileName(name: string): string {
  return `${slugify(name || "bot")}${BOT_FILE_EXTENSION}`;
}

/** Trigger a browser download of the bot file for the given values. */
export function downloadBotFile(values: BotFormValues): void {
  const blob = new Blob([serializeBotFile(values)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = botFileName(values.name);
  anchor.click();
  URL.revokeObjectURL(url);
}
