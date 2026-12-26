/**
 * SillyTavern-style macros: `{{user}}` and `{{char}}` (plus a few common
 * aliases) are replaced with the names and definitions of the active chat.
 */
export interface MacroContext {
  /** The user's name (persona name, or account name). */
  user?: string;
  /** The person speaking as the user, when a persona is selected. */
  persona?: string;
  /** The character's in-chat name. */
  char?: string;
  description?: string;
  scenario?: string;
  personality?: string;
}

function resolve(value: string | undefined, fallback: string): string {
  const trimmed = value?.trim();
  return trimmed ? trimmed : fallback;
}

/** Replace known `{{macro}}` tokens; unknown tokens are left untouched. */
export function substituteMacros(text: string, context: MacroContext): string {
  if (!text || !text.includes("{{")) return text;
  const user = resolve(context.user ?? context.persona, "User");
  const char = resolve(context.char, "Assistant");
  const replacements: Record<string, string> = {
    user,
    char,
    charifnotgroup: char,
    persona: resolve(context.persona ?? context.user, user),
    description: context.description ?? "",
    scenario: context.scenario ?? "",
    personality: context.personality ?? "",
  };
  return text.replace(
    /\{\{\s*([a-zA-Z][a-zA-Z0-9_]*)\s*\}\}/g,
    (match, name: string) => {
      const value = replacements[name.toLowerCase()];
      return value === undefined ? match : value;
    },
  );
}
