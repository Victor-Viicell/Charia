import { createSignal } from "solid-js";

import type { SortId } from "./catalog-filters";

/**
 * Profile fields and viewer preferences. Account-level fields are also stored
 * on the server (`/api/profile/preferences`) and cached in local storage;
 * `blurNsfw` stays device-local.
 */
export interface ProfilePreferences {
  bio: string;
  /** Tags the reader follows; used to shape the home timeline. */
  followedTags: string[];
  /** Tags whose content is hidden from timelines, catalogs, and search. */
  blockedTags: string[];
  /** Default order for browse and search results. */
  defaultSort: SortId;
  /** Empty string means any language. */
  preferredLanguage: string;
  showNsfw: boolean;
  blurNsfw: boolean;
}

/** The subset of {@link ProfilePreferences} synced with the account. */
export type AccountProfilePreferences = Omit<ProfilePreferences, "blurNsfw">;

export const PROFILE_PREFERENCES_KEY = "charia-profile-preferences";

const API_BASE = import.meta.env.VITE_API_URL ?? "";

const DEFAULTS: ProfilePreferences = {
  bio: "",
  followedTags: [],
  blockedTags: [],
  defaultSort: "latest",
  preferredLanguage: "",
  showNsfw: true,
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

function persist(next: ProfilePreferences): void {
  try {
    storage()?.setItem(PROFILE_PREFERENCES_KEY, JSON.stringify(next));
  } catch {
    // Persistence is best-effort (private browsing / disabled storage).
  }
}

export function readProfilePreferences(): ProfilePreferences {
  try {
    const raw = storage()?.getItem(PROFILE_PREFERENCES_KEY);
    if (!raw) return { ...DEFAULTS };
    const parsed = JSON.parse(raw) as Partial<ProfilePreferences>;
    return {
      bio: typeof parsed.bio === "string" ? parsed.bio : DEFAULTS.bio,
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

/** True when avatars for NSFW content should be blurred for this viewer. */
export function shouldBlurNsfw(nsfw: boolean | null | undefined): boolean {
  return Boolean(nsfw) && preferences().blurNsfw;
}

/** Merge a patch into the stored preferences and persist them locally. */
export function setProfilePreferences(
  patch: Partial<ProfilePreferences>,
): ProfilePreferences {
  const next = { ...preferences(), ...patch };
  setPreferences(next);
  persist(next);
  return next;
}

function sanitizeAccount(
  raw: Partial<AccountProfilePreferences>,
): AccountProfilePreferences {
  return {
    bio: typeof raw.bio === "string" ? raw.bio : DEFAULTS.bio,
    followedTags: Array.isArray(raw.followedTags)
      ? raw.followedTags.filter(
          (tag): tag is string => typeof tag === "string",
        )
      : DEFAULTS.followedTags,
    blockedTags: Array.isArray(raw.blockedTags)
      ? raw.blockedTags.filter(
          (tag): tag is string => typeof tag === "string",
        )
      : DEFAULTS.blockedTags,
    defaultSort: isSortId(raw.defaultSort)
      ? raw.defaultSort
      : DEFAULTS.defaultSort,
    preferredLanguage:
      typeof raw.preferredLanguage === "string"
        ? raw.preferredLanguage
        : DEFAULTS.preferredLanguage,
    showNsfw:
      typeof raw.showNsfw === "boolean" ? raw.showNsfw : DEFAULTS.showNsfw,
  };
}

function accountFromPreferences(
  current: ProfilePreferences,
): AccountProfilePreferences {
  return {
    bio: current.bio,
    followedTags: current.followedTags,
    blockedTags: current.blockedTags,
    defaultSort: current.defaultSort,
    preferredLanguage: current.preferredLanguage,
    showNsfw: current.showNsfw,
  };
}

async function requestAccountPreferences(
  init?: RequestInit,
): Promise<{ preferences: AccountProfilePreferences; stored: boolean }> {
  const response = await fetch(`${API_BASE}/api/profile/preferences`, {
    credentials: "include",
    ...init,
    headers: {
      ...(init?.body ? { "content-type": "application/json" } : {}),
      ...init?.headers,
    },
  });
  const data = (await response.json().catch(() => null)) as {
    preferences?: Partial<AccountProfilePreferences>;
    stored?: boolean;
    error?: string;
  } | null;
  if (!response.ok || !data?.preferences) {
    throw new Error(data?.error ?? "Could not sync your preferences.");
  }
  return {
    preferences: sanitizeAccount(data.preferences),
    stored: data.stored !== false,
  };
}

/** Pull account preferences after sign-in so they apply on this device too. */
export async function hydrateAccountPreferences(): Promise<void> {
  try {
    const result = await requestAccountPreferences();
    const blurNsfw = preferences().blurNsfw;
    if (!result.stored) {
      // Preferences saved before account sync existed: seed the server from
      // the values cached on this device.
      await saveAccountPreferences(accountFromPreferences(preferences()));
      return;
    }
    setProfilePreferences({ ...result.preferences, blurNsfw });
  } catch {
    // Offline or signed out: keep the cached local preferences.
  }
}

/** Clear cached account preferences on sign-out, keeping device-local blur. */
export function clearAccountPreferences(): void {
  const next: ProfilePreferences = {
    ...DEFAULTS,
    blurNsfw: preferences().blurNsfw,
  };
  setPreferences(next);
  persist(next);
}

/** Save account preferences to the server and mirror them locally. */
export async function saveAccountPreferences(
  patch: AccountProfilePreferences,
): Promise<AccountProfilePreferences> {
  const result = await requestAccountPreferences({
    method: "PUT",
    body: JSON.stringify(patch),
  });
  setProfilePreferences({
    ...result.preferences,
    blurNsfw: preferences().blurNsfw,
  });
  return result.preferences;
}
