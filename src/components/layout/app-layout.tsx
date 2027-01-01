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
  "/sessions",
  "/subscription",
  "/notifications",
  "/admin",
];

function isProtectedPath(pathname: string): boolean {
  return PROTECTED_ROUTES.some(
    (route) => pathname === route || pathname.startsWith(`${route}/`),
  );
}

/**
 * Full-width routes: bot/lorebook/user/tag details and every search or browse
 * page (catalog roots and site search).
 */
function isFullWidthPath(pathname: string): boolean {
  if (pathname === "/" || pathname === "/home") return true;
  if (/^\/(?:bots|lorebooks|users|tags)\/[^/]+\/?$/.test(pathname)) return true;
  return /^\/(?:search|bots|lorebooks|users|tags|leaderboard|my_bots|my_lorebooks|my_favorites|my_sessions)\/?$/.test(
    pathname,
  );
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
  const isFullWidth = createMemo(() => isFullWidthPath(location.pathname));
  /** Sessions render as a standalone screen with their own header. */
  const isSession = createMemo(
    () =>
      /^\/sessions\/[^/]+\/?$/.test(location.pathname),
  );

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
                    fullWidth={isFullWidth()}
                    noNav={location.pathname === "/"}
                  >
                    {props.children}
                  </PublicShell>
                }
              >
                <Show
                  when={isSession()}
                  fallback={
                    <AppShell fullWidth={isFullWidth()}>
                      {props.children}
                    </AppShell>
                  }
                >
                  <div class="bg-background min-h-dvh">{props.children}</div>
                </Show>
              </Show>
            }
          >
            <PublicShell fullWidth={isFullWidth()}>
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
