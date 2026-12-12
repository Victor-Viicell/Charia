import { z } from "zod";

import { lorebookFormSchema, type LorebookFormValues } from "./schemas";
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

/**
 * Parse and validate a lorebook file's contents. Throws an `Error` with a
 * readable message when the JSON or the definition is invalid.
 */
export function parseLorebookFile(text: string): LorebookFile {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error("That file isn't valid JSON.");
  }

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
  return result.data;
}

/** Filename for a lorebook export, e.g. `aetheria-atlas.charia.json`. */
export function lorebookFileName(name: string): string {
  return `${slugify(name || "lorebook")}${LOREBOOK_FILE_EXTENSION}`;
}

/** Trigger a browser download of the lorebook file for the given values. */
export function downloadLorebookFile(values: LorebookFormValues): void {
  const blob = new Blob([serializeLorebookFile(values)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = lorebookFileName(values.name);
  anchor.click();
  URL.revokeObjectURL(url);
}
