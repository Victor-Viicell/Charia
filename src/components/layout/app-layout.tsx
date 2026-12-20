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
import { LoginRequiredDialog } from "~/components/login-required-dialog";
import { Spinner } from "~/components/ui/spinner";
import { useAuth } from "~/lib/auth";

/**
 * Routes that require a signed-in user. Anything not listed here is public and
 * renders inside {@link PublicShell} for signed-out visitors.
 */
const PROTECTED_ROUTES = [
  "/home",
  "/create_bot",
  "/create_lorebook",
  "/profile",
  "/my_bots",
  "/my_lorebooks",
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

/** Bot, lorebook, user, and tag detail routes fill the full content width. */
function isDetailPath(pathname: string): boolean {
  return /^\/(?:bots|lorebooks|users|tags)\/[^/]+\/?$/.test(pathname);
}

/**
 * Root route wrapper. Chooses public vs. application chrome and asks a
 * signed-out visitor to sign in before a members-only page renders.
 */
export const AppLayout: ParentComponent = (props) => {
  const auth = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const isLogin = () => location.pathname === "/login";
  const isDetail = createMemo(() => isDetailPath(location.pathname));

  /** Signed-out visitor trying to open a members-only page. */
  const requiresAuth = createMemo(
    () => !auth.isAuthenticated() && isProtectedPath(location.pathname),
  );

  /** Signed-in user who landed on the sign-in screen. */
  const redirecting = createMemo(
    () => auth.isAuthenticated() && isLogin(),
  );

  createEffect(redirecting, (redirect) => {
    if (redirect) navigate("/home", { replace: true });
  });

  return (
    <Show
      when={!auth.isLoading() && !redirecting()}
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
            when={requiresAuth()}
            fallback={
              <Show
                when={auth.isAuthenticated()}
                fallback={
                  <PublicShell
                    bleed={location.pathname === "/"}
                    fullWidth={isDetail()}
                    noNav={location.pathname === "/"}
                  >
                    {props.children}
                  </PublicShell>
                }
              >
                <AppShell fullWidth={isDetail()}>{props.children}</AppShell>
              </Show>
            }
          >
            <PublicShell fullWidth={isDetail()}>
              <div class="grid place-items-center py-24 text-center">
                <p class="text-muted-foreground text-sm">
                  Sign in to view this page.
                </p>
              </div>
            </PublicShell>
            <LoginRequiredDialog
              onDismiss={() => navigate("/", { replace: true })}
            />
          </Show>
        }
      >
        <AuthLayout>{props.children}</AuthLayout>
      </Show>
    </Show>
  );
};
