import { useLocation } from "@solidjs/router";
import { For, Show, type ParentComponent } from "solid-js";

import { Brand } from "~/components/layout/brand";
import { ThemeSwitcher } from "~/components/theme-switcher";
import { buttonVariants } from "~/components/ui/button";
import { isNavLinkActive } from "~/lib/nav";
import { cn } from "~/lib/utils";

const PUBLIC_LINKS = [
  { href: "/bots", label: "Bots" },
  { href: "/lorebooks", label: "Lorebooks" },
  { href: "/leaderboard", label: "Leaderboard" },
];

function PublicNavLink(props: { href: string; label: string; class?: string }) {
  const location = useLocation();
  const active = () => isNavLinkActive(location.pathname, props.href);
  return (
    <a
      href={props.href}
      data-active={active() ? "" : undefined}
      aria-current={active() ? "page" : undefined}
      class={cn(
        buttonVariants({ variant: "ghost", size: "sm" }),
        props.class,
      )}
    >
      {props.label}
    </a>
  );
}

export interface PublicShellProps {
  /** Render children edge-to-edge (the landing page supplies its own container). */
  bleed?: boolean;
  /** Skip the centered max-width wrapper while keeping the page padding. */
  fullWidth?: boolean;
  /**
   * Keep the header's **identity** — the logo, the name, the theme button — and drop its
   * **navigation** (the section links and the two account buttons). The landing page is a poster: its
   * hero already carries the ways in, so a nav above it competes with the one screen that has to land
   * first. The wordmark stays, because a page with no brand at all is a page from nowhere.
   */
  noNav?: boolean;
}

/** Chrome for signed-out visitors: marketing header plus footer. */
export const PublicShell: ParentComponent<PublicShellProps> = (props) => (
  <div class="bg-background flex min-h-screen flex-col">
    <header class="bg-background/80 sticky top-0 z-20 border-b backdrop-blur">
      <div class="mx-auto flex h-14 w-full max-w-6xl items-center gap-4 px-4">
        <Brand />
        <Show when={!props.noNav}>
        <nav class="hidden items-center gap-1 md:flex">
          <For each={PUBLIC_LINKS}>
            {(link) => (
              <PublicNavLink
                href={link.href}
                label={link.label}
                class="text-muted-foreground data-active:text-foreground"
              />
            )}
          </For>
        </nav>
        </Show>
        <div class="ml-auto flex items-center gap-2">
          <ThemeSwitcher />
          <Show when={!props.noNav}>
          <a
            href="/login"
            class={cn(
              buttonVariants({ variant: "ghost", size: "sm" }),
              "hidden sm:inline-flex",
            )}
          >
            Sign in
          </a>
          <a href="/login" class={buttonVariants({ size: "sm" })}>
            Get started
          </a>
          </Show>
          <Show when={props.noNav}>
            <a href="/login" class={buttonVariants({ size: "sm" })}>
              Sign in
            </a>
          </Show>
        </div>
      </div>

      <Show when={!props.noNav}>
      <nav class="border-t md:hidden">
        <div class="mx-auto flex w-full max-w-6xl items-center gap-1 overflow-x-auto px-2 py-1.5">
          <For each={PUBLIC_LINKS}>
            {(link) => (
              <PublicNavLink
                href={link.href}
                label={link.label}
                class="shrink-0 data-active:text-foreground text-muted-foreground"
              />
            )}
          </For>
        </div>
      </nav>
      </Show>
    </header>

    <main class={cn("flex-1", !props.bleed && "px-4 py-6 md:px-6 lg:px-8")}>
      <div
        class={cn(
          !props.bleed && "app-content-container",
          !props.bleed &&
            (props.fullWidth
              ? "w-full"
              : "mx-auto w-full max-w-6xl"),
        )}
      >
        {props.children}
      </div>
    </main>

    <footer class="border-t">
      <div class="mx-auto w-full max-w-6xl px-4 py-6">
        <p class="text-muted-foreground text-xs">
          © {new Date().getFullYear()} Charia. All rights reserved.
        </p>
      </div>
    </footer>
  </div>
);
