import { useLocation, useNavigate } from "@solidjs/router";
import {
  Show,
  createEffect,
  createMemo,
  type ParentComponent,
} from "solid-js";

import { AppShell } from "~/components/layout/app-shell";
import { AuthLayout } from "~/components/layout/auth-layout";
import { PublicShell } from "~/components/layout/public-shell";
import { Spinner } from "~/components/ui/spinner";
import { useAuth } from "~/lib/auth";

/** Routes that require a signed-in user. */
const PROTECTED_ROUTES = [
  "/home",
  "/create_bot",
  "/create_lorebook",
  "/profile",
  "/my_bots",
  "/my_lorebooks",
  "/my_presets",
  "/my_favorites",
  "/my_sessions",
  "/subscription",
  "/notifications",
];

function isProtectedPath(pathname: string): boolean {
  return PROTECTED_ROUTES.some(
    (route) => pathname === route || pathname.startsWith(`${route}/`),
  );
}

/**
 * Root route wrapper. Chooses public vs. application chrome and enforces the
 * authentication guard before a protected page renders.
 */
export const AppLayout: ParentComponent = (props) => {
  const auth = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  createEffect(
    () => ({ authenticated: auth.isAuthenticated(), pathname: location.pathname }),
    (state) => {
      if (!state.authenticated && isProtectedPath(state.pathname)) {
        navigate("/login", { replace: true });
      } else if (state.authenticated && state.pathname === "/login") {
        navigate("/home", { replace: true });
      }
    },
  );

  const redirecting = createMemo(() => {
    const authenticated = auth.isAuthenticated();
    const pathname = location.pathname;
    if (!authenticated && isProtectedPath(pathname)) return true;
    if (authenticated && pathname === "/login") return true;
    return false;
  });

  const isLogin = () => location.pathname === "/login";

  return (
    <Show
      when={!redirecting()}
      fallback={
        <div class="bg-background grid min-h-screen place-items-center">
          <Spinner class="text-muted-foreground size-6" />
        </div>
      }
    >
      <Show
        when={isLogin()}
        fallback={
          <Show
            when={auth.isAuthenticated()}
            fallback={
              <PublicShell
                bleed={location.pathname === "/"}
                noHeader={location.pathname === "/"}
              >
                {props.children}
              </PublicShell>
            }
          >
            <AppShell>{props.children}</AppShell>
          </Show>
        }
      >
        <AuthLayout>{props.children}</AuthLayout>
      </Show>
    </Show>
  );
};
