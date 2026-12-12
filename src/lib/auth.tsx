import {
  createContext,
  createMemo,
  createSignal,
  useContext,
  type ParentComponent,
} from "solid-js";

import { authClient } from "./auth-client";
import type { AuthUser, Plan } from "./schemas";

export type { Plan } from "./schemas";

/** Social providers offered on the sign-in screen. */
export type AuthProvider = "google" | "discord" | "github";

/** The subset of Better Auth's user record this app reads. */
interface SessionUser {
  id: string;
  name: string;
  email: string;
  createdAt: Date | string;
  plan?: string | null;
}

interface SessionData {
  user: SessionUser;
}

export interface AuthContextValue {
  user: () => AuthUser | null;
  isAuthenticated: () => boolean;
  /** True while the initial session request is in flight. */
  isLoading: () => boolean;
  /** Starts the OAuth redirect for a provider. */
  signInWithProvider: (provider: AuthProvider) => Promise<void>;
  logout: () => void;
  updateProfile: (
    patch: Partial<Pick<AuthUser, "displayName" | "plan">>,
  ) => void;
}

const AuthContext = createContext<AuthContextValue>();

function toPlan(value: unknown): Plan {
  return value === "plus" || value === "pro" ? value : "free";
}

/** Map Better Auth's user onto the app's existing profile shape. */
function toAuthUser(user: SessionUser): AuthUser {
  const email = user.email.toLowerCase();
  const handle = email.split("@")[0] || "guest";
  return {
    username: handle,
    displayName: user.name || handle,
    email,
    plan: toPlan(user.plan),
    joinedAt: new Date(user.createdAt).toISOString(),
  };
}

/**
 * Wraps Better Auth's vanilla client in the app's context API so pages keep
 * using `useAuth()` unchanged. We track the session in a signal because the
 * Solid adapter is not compatible with Solid 2.
 */
export const AuthProvider: ParentComponent = (props) => {
  const [session, setSession] = createSignal<SessionData | null>(null);
  const [isPending, setIsPending] = createSignal(true);

  const refresh = async () => {
    try {
      const result = await authClient.getSession();
      setSession((result.data as SessionData | null) ?? null);
    } catch {
      setSession(null);
    } finally {
      setIsPending(false);
    }
  };

  // Initial session load. This runs once when the provider is created.
  void refresh();

  const user = createMemo(() => {
    const current = session()?.user;
    return current ? toAuthUser(current) : null;
  });

  const value: AuthContextValue = {
    user,
    isAuthenticated: () => user() !== null,
    isLoading: () => isPending(),
    signInWithProvider: async (provider) => {
      await authClient.signIn.social({ provider });
    },
    logout: () => {
      void (async () => {
        await authClient.signOut();
        await refresh();
      })();
    },
    updateProfile: (patch) => {
      const payload: { name?: string; plan?: string } = {};
      if (patch.displayName !== undefined) payload.name = patch.displayName;
      if (patch.plan !== undefined) payload.plan = patch.plan;
      if (Object.keys(payload).length === 0) return;
      void (async () => {
        await authClient.updateUser(
          payload as Parameters<typeof authClient.updateUser>[0],
        );
        await refresh();
      })();
    },
  };

  return <AuthContext value={value}>{props.children}</AuthContext>;
};

export function useAuth(): AuthContextValue {
  return useContext(AuthContext);
}
