/**
 * Formatting rules for content tags, shared by the client (TagField) and the
 * server (tag bookkeeping) so stored and displayed tags always match.
 *
 * - Spaces become underscores: `Dungeons And Dragons` → `Dungeons_And_Dragons`
 * - Each word starts with an uppercase letter: `roleplay` → `Roleplay`
 * - A word that is entirely uppercase is left alone: `RPG`, `SFW`, `NSFW`
 */
function formatWord(word: string): string {
  // Split on hyphens so `sci-fi` → `Sci-Fi`, while keeping the hyphen.
  return word
    .split("-")
    .map((part) => {
      const letters = part.replace(/[^A-Za-z]/g, "");
      // Leave acronyms (all-uppercase words) as typed.
      if (letters && letters === letters.toUpperCase()) return part;
      const lower = part.toLowerCase();
      // Capitalize the first character (a digit stays a digit).
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join("-");
}

/** Normalize free-form tag input into the canonical display format. */
export function formatTag(raw: string): string {
  return raw
    .trim()
    .replace(/^#+/, "")
    .split(/[\s_]+/)
    .filter(Boolean)
    .map(formatWord)
    .join("_");
}

/**
 * A comparison key that ignores case and treats spaces, underscores, and
 * hyphens as equivalent, so `Sci-Fi`, `sci fi`, and `sci_fi` all match.
 */
export function tagKey(raw: string): string {
  return formatTag(raw)
    .toLowerCase()
    .replace(/[\s_-]+/g, "-");
}
