import { createSignal } from "solid-js";

import type { SortId } from "./catalog-filters";

/** A saved identity the reader can use when chatting with bots. */
export interface Persona {
  id: string;
  name: string;
  description: string;
}

/**
 * Profile fields that are not stored on the Better Auth user (bio and viewer
 * preferences). Kept in local storage next to the theme choice so the profile
 * form can persist them across reloads.
 */
export interface ProfilePreferences {
  bio: string;
  /** Identities the reader has saved for roleplay. */
  personas: Persona[];
  /** Tags the reader follows; used to shape the home timeline. */
  followedTags: string[];
  /** Tags whose content is hidden from timelines, catalogs, and search. */
  blockedTags: string[];
  /** Default order for browse and search results. */
  defaultSort: SortId;
  /** Empty string means any language. */
  preferredLanguage: string;
  showNsfw: boolean;
  showNsfl: boolean;
  blurNsfw: boolean;
}

export const PROFILE_PREFERENCES_KEY = "charia-profile-preferences";

const DEFAULTS: ProfilePreferences = {
  bio: "",
  personas: [],
  followedTags: [],
  blockedTags: [],
  defaultSort: "latest",
  preferredLanguage: "",
  showNsfw: true,
  showNsfl: true,
  blurNsfw: false,
};

function storage(): Storage | undefined {
  if (typeof window === "undefined") return undefined;
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

function isSortId(value: unknown): value is SortId {
  return value === "latest" || value === "alphabetical";
}

export function readProfilePreferences(): ProfilePreferences {
  try {
    const raw = storage()?.getItem(PROFILE_PREFERENCES_KEY);
    if (!raw) return { ...DEFAULTS };
    const parsed = JSON.parse(raw) as Partial<ProfilePreferences>;
    return {
      bio: typeof parsed.bio === "string" ? parsed.bio : DEFAULTS.bio,
      personas: Array.isArray(parsed.personas)
        ? parsed.personas.flatMap((persona) => {
            if (!persona || typeof persona !== "object") return [];
            const entry = persona as Partial<Persona>;
            if (typeof entry.id !== "string" || !entry.id) return [];
            if (typeof entry.name !== "string" || !entry.name.trim()) return [];
            return [
              {
                id: entry.id,
                name: entry.name,
                description:
                  typeof entry.description === "string"
                    ? entry.description
                    : "",
              },
            ];
          })
        : DEFAULTS.personas,
      followedTags: Array.isArray(parsed.followedTags)
        ? parsed.followedTags.filter(
            (tag): tag is string => typeof tag === "string",
          )
        : DEFAULTS.followedTags,
      blockedTags: Array.isArray(parsed.blockedTags)
        ? parsed.blockedTags.filter(
            (tag): tag is string => typeof tag === "string",
          )
        : DEFAULTS.blockedTags,
      defaultSort: isSortId(parsed.defaultSort)
        ? parsed.defaultSort
        : DEFAULTS.defaultSort,
      preferredLanguage:
        typeof parsed.preferredLanguage === "string"
          ? parsed.preferredLanguage
          : DEFAULTS.preferredLanguage,
      showNsfw:
        typeof parsed.showNsfw === "boolean"
          ? parsed.showNsfw
          : DEFAULTS.showNsfw,
      showNsfl:
        typeof parsed.showNsfl === "boolean"
          ? parsed.showNsfl
          : DEFAULTS.showNsfl,
      blurNsfw:
        typeof parsed.blurNsfw === "boolean"
          ? parsed.blurNsfw
          : DEFAULTS.blurNsfw,
    };
  } catch {
    return { ...DEFAULTS };
  }
}

const [preferences, setPreferences] = createSignal<ProfilePreferences>(
  readProfilePreferences(),
);

/** Reactive viewer preferences shared by the profile form and catalogs. */
export { preferences as profilePreferences };

/** Merge a patch into the stored preferences and persist them. */
export function setProfilePreferences(
  patch: Partial<ProfilePreferences>,
): ProfilePreferences {
  const next = { ...preferences(), ...patch };
  setPreferences(next);
  try {
    storage()?.setItem(PROFILE_PREFERENCES_KEY, JSON.stringify(next));
  } catch {
    // Persistence is best-effort (private browsing / disabled storage).
  }
  return next;
}
