import {
  createContext,
  createMemo,
  createSignal,
  useContext,
  type Accessor,
  type ParentComponent,
} from "solid-js";

import { authUserSchema, type AuthUser } from "~/lib/schemas";

export type { AuthUser, Plan } from "~/lib/schemas";

/** Social providers offered on the sign-in screen. */
export type AuthProvider = "google" | "discord" | "github";

export interface AuthContextValue {
  user: Accessor<AuthUser | null>;
  isAuthenticated: Accessor<boolean>;
  /** Mock sign-in used until a real backend exists. */
  login: (username: string) => AuthUser;
  /** Mock provider sign-in used until a real backend exists. */
  loginWithProvider: (provider: AuthProvider) => AuthUser;
  logout: () => void;
  /** Merge a profile patch into the signed-in user and persist it. */
  updateProfile: (patch: Partial<Omit<AuthUser, "username">>) => void;
}

export const AUTH_STORAGE_KEY = "charia-auth";

const AuthContext = createContext<AuthContextValue>();

function storage(): Storage | undefined {
  if (typeof window === "undefined") return undefined;
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

function readStoredUser(): AuthUser | null {
  try {
    const raw = storage()?.getItem(AUTH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = authUserSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function persistUser(user: AuthUser | null): void {
  try {
    if (user) storage()?.setItem(AUTH_STORAGE_KEY, JSON.stringify(user));
    else storage()?.removeItem(AUTH_STORAGE_KEY);
  } catch {
    // Persistence is best-effort (private browsing / disabled storage).
  }
}

export function createUserFromUsername(username: string): AuthUser {
  const handle = username.trim().replace(/^@/, "") || "guest";
  const displayName = handle
    .split(/[-_.]/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");

  return {
    username: handle.toLowerCase(),
    displayName: displayName || "Guest",
    email: `${handle.toLowerCase()}@charia.com`,
    plan: "free",
    joinedAt: new Date().toISOString(),
  };
}

const PROVIDER_PROFILES: Record<
  AuthProvider,
  { username: string; displayName: string }
> = {
  google: { username: "google-user", displayName: "Google User" },
  discord: { username: "discord-user", displayName: "Discord User" },
  github: { username: "github-user", displayName: "GitHub User" },
};

export function createUserFromProvider(provider: AuthProvider): AuthUser {
  const profile = PROVIDER_PROFILES[provider];
  return {
    username: profile.username,
    displayName: profile.displayName,
    email: `${profile.username}@charia.com`,
    plan: "free",
    joinedAt: new Date().toISOString(),
  };
}

export const AuthProvider: ParentComponent = (props) => {
  const [user, setUser] = createSignal<AuthUser | null>(readStoredUser());

  const value: AuthContextValue = {
    user,
    isAuthenticated: createMemo(() => user() !== null),
    login: (username) => {
      const next = createUserFromUsername(username);
      setUser(next);
      persistUser(next);
      return next;
    },
    loginWithProvider: (provider) => {
      const next = createUserFromProvider(provider);
      setUser(next);
      persistUser(next);
      return next;
    },
    logout: () => {
      setUser(null);
      persistUser(null);
    },
    updateProfile: (patch) => {
      const current = user();
      if (!current) return;
      const next = { ...current, ...patch };
      setUser(next);
      persistUser(next);
    },
  };

  return <AuthContext value={value}>{props.children}</AuthContext>;
};

export function useAuth(): AuthContextValue {
  return useContext(AuthContext);
}
