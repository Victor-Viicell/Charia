const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

function decodeEntity(entity: string): string {
  const lower = entity.toLowerCase();
  if (lower in ENTITIES) return ENTITIES[lower] ?? "";
  if (lower.startsWith("#x")) {
    const code = Number.parseInt(lower.slice(2), 16);
    return code > 0 && code <= 0x10ffff
      ? String.fromCodePoint(code)
      : `&${entity};`;
  }
  if (lower.startsWith("#")) {
    const code = Number.parseInt(lower.slice(1), 10);
    return code > 0 && code <= 0x10ffff
      ? String.fromCodePoint(code)
      : `&${entity};`;
  }
  return `&${entity};`;
}

/** Strips rich HTML/Markdown formatting down to readable preview text. */
export function richTextToPlainText(value: string): string {
  return value
    .replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (_match, entity: string) =>
      decodeEntity(entity),
    )
    .replace(/\*+/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
