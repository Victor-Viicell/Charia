import {
  createContext,
  createMemo,
  createSignal,
  useContext,
  type ParentComponent,
} from "solid-js";

import { authClient } from "./auth-client";
import {
  clearAccountPreferences,
  hydrateAccountPreferences,
} from "./profile-preferences";
import { normalizeBillingPeriod, normalizeInkTier } from "./ink";
import type { AuthUser, Plan } from "./schemas";

export type { Plan } from "./schemas";

/** Social providers offered on the sign-in screen. */
export type AuthProvider = "google" | "discord" | "github";

/** The subset of Better Auth's user record this app reads. */
interface SessionUser {
  id: string;
  name: string;
  email: string;
  username?: string | null;
  image?: string | null;
  createdAt: Date | string;
  plan?: string | null;
  billingPeriod?: string | null;
  stripeCancelAtPeriodEnd?: boolean | null;
  stripeCurrentPeriodEnd?: Date | string | null;
  pendingPlan?: string | null;
  pendingBillingPeriod?: string | null;
  pendingPlanEffectiveAt?: Date | string | null;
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
  logout: () => Promise<void>;
  updateProfile: (
    patch: Partial<
      Pick<AuthUser, "displayName" | "avatarUrl" | "username">
    >,
  ) => Promise<void>;
  /** Re-fetch the session (e.g. after Stripe checkout or a plan change). */
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>();

function toPlan(value: unknown): Plan {
  return normalizeInkTier(value);
}

/** Map Better Auth's user onto the app's existing profile shape. */
function toAuthUser(user: SessionUser): AuthUser {
  const email = user.email.toLowerCase();
  const handle = email.split("@")[0] || "guest";
  return {
    username: user.username?.trim() || handle,
    hasUsername: Boolean(user.username?.trim()),
    displayName: user.name || handle,
    email,
    plan: toPlan(user.plan),
    billingPeriod: normalizeBillingPeriod(user.billingPeriod),
    cancelAtPeriodEnd: Boolean(user.stripeCancelAtPeriodEnd),
    planPeriodEnd: user.stripeCurrentPeriodEnd
      ? new Date(user.stripeCurrentPeriodEnd).toISOString()
      : null,
    pendingPlan: user.pendingPlan
      ? (normalizeInkTier(user.pendingPlan) as "starter" | "pro" | "ultra")
      : null,
    pendingBillingPeriod: user.pendingBillingPeriod
      ? normalizeBillingPeriod(user.pendingBillingPeriod)
      : null,
    pendingPlanEffectiveAt: user.pendingPlanEffectiveAt
      ? new Date(user.pendingPlanEffectiveAt).toISOString()
      : null,
    joinedAt: new Date(user.createdAt).toISOString(),
    avatarUrl: user.image ?? null,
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
      const data = (result.data as SessionData | null) ?? null;
      setSession(data);
      // Load account preferences before pages render so profile fields and
      // content filters start with the server values.
      if (data?.user) await hydrateAccountPreferences();
      else clearAccountPreferences();
    } catch {
      setSession(null);
      clearAccountPreferences();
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
    logout: async () => {
      await authClient.signOut();
      await refresh();
    },
    refresh,
    updateProfile: async (patch) => {
      const payload: {
        name?: string;
        image?: string | null;
        username?: string;
      } = {};
      if (patch.displayName !== undefined) payload.name = patch.displayName;
      if (patch.avatarUrl !== undefined) payload.image = patch.avatarUrl;
      if (patch.username !== undefined) payload.username = patch.username;
      if (Object.keys(payload).length === 0) return;
      const result = await authClient.updateUser(
        payload as Parameters<typeof authClient.updateUser>[0],
      );
      if (result.error) {
        throw new Error(
          result.error.message ?? "Could not update your profile.",
        );
      }
      await refresh();
    },
  };

  return <AuthContext value={value}>{props.children}</AuthContext>;
};

export function useAuth(): AuthContextValue {
  return useContext(AuthContext);
}
