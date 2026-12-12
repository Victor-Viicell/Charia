import { z } from "zod";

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

/**
 * Parse and validate a bot file's contents. Throws an `Error` with a readable
 * message when the JSON or the bot definition is invalid.
 */
export function parseBotFile(text: string): BotFile {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error("That file isn't valid JSON.");
  }

  const result = botFileSchema.safeParse(json);
  if (!result.success) {
    const issue = result.error.issues[0];
    const path = issue?.path.join(".");
    const detail = issue?.message ?? "The bot definition is incomplete.";
    throw new Error(
      path ? `Invalid bot file at “${path}”: ${detail}` : `Invalid bot file: ${detail}`,
    );
  }
  return result.data;
}

/** Filename for a bot export, e.g. `aria-the-bard.charia.json`. */
export function botFileName(name: string): string {
  return `${slugify(name || "bot")}${BOT_FILE_EXTENSION}`;
}

/** Trigger a browser download of the bot file for the given values. */
export function downloadBotFile(values: BotFormValues): void {
  const blob = new Blob([serializeBotFile(values)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = botFileName(values.name);
  anchor.click();
  URL.revokeObjectURL(url);
}
