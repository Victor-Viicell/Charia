import { ApiError } from "./content";

export interface UpgradePrompt {
  title: string;
  description: string;
}

/** Friendly dialog titles for limits that a higher plan removes. */
const UPGRADE_TITLES: Record<string, string> = {
  persona_limit_reached: "Persona limit reached",
  swipe_limit_reached: "Swipe limit reached",
  pin_limit_reached: "Pinned memory limit reached",
  insufficient_ink: "Ink Well is empty",
};

/**
 * Turn a tier-limit API error into an upgrade prompt, or return null for
 * ordinary errors that should stay in the inline error message.
 */
export function upgradePromptFor(error: unknown): UpgradePrompt | null {
  if (!(error instanceof ApiError)) return null;
  const title = error.code ? UPGRADE_TITLES[error.code] : undefined;
  if (!title) return null;
  return { title, description: error.message };
}
