import { For, Show, type ParentComponent } from "solid-js";

import { Brand } from "~/components/layout/brand";
import { ThemeSwitcher } from "~/components/theme-switcher";
import { buttonVariants } from "~/components/ui/button";
import { cn } from "~/lib/utils";

const PUBLIC_LINKS = [
  { href: "/bots", label: "Bots" },
  { href: "/lorebooks", label: "Lorebooks" },
  { href: "/presets", label: "Presets" },
  { href: "/leaderboard", label: "Leaderboard" },
];

export interface PublicShellProps {
  /** Render children edge-to-edge (the landing page supplies its own container). */
  bleed?: boolean;
  /**
   * Draw the chrome without the header. The landing page is a poster: its hero already carries the
   * two ways in (Get started, Browse characters), so a nav above it competes with the one screen that
   * has to land before anything else. The footer stays — it is not navigation.
   */
  noHeader?: boolean;
}

/** Chrome for signed-out visitors: marketing header plus footer. */
export const PublicShell: ParentComponent<PublicShellProps> = (props) => (
  <div class="bg-background flex min-h-screen flex-col">
    <Show when={!props.noHeader}>
    <header class="bg-background/80 sticky top-0 z-20 border-b backdrop-blur">
      <div class="mx-auto flex h-14 w-full max-w-6xl items-center gap-4 px-4">
        <Brand />
        <nav class="hidden items-center gap-1 md:flex">
          <For each={PUBLIC_LINKS}>
            {(link) => (
              <a
                href={link.href}
                class={cn(
                  buttonVariants({ variant: "ghost", size: "sm" }),
                  "text-muted-foreground data-[active]:text-foreground",
                )}
              >
                {link.label}
              </a>
            )}
          </For>
        </nav>
        <div class="ml-auto flex items-center gap-2">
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
        </div>
      </div>

      <nav class="border-t md:hidden">
        <div class="mx-auto flex w-full max-w-6xl items-center gap-1 overflow-x-auto px-2 py-1.5">
          <For each={PUBLIC_LINKS}>
            {(link) => (
              <a
                href={link.href}
                class={cn(
                  buttonVariants({ variant: "ghost", size: "sm" }),
                  "shrink-0 text-muted-foreground data-[active]:text-foreground",
                )}
              >
                {link.label}
              </a>
            )}
          </For>
        </div>
      </nav>
    </header>
    </Show>

    <main class={cn("flex-1", !props.bleed && "px-4 py-6 md:px-6 lg:px-8")}>
      <div class={cn(!props.bleed && "mx-auto w-full max-w-6xl")}>
        {props.children}
      </div>
    </main>

    <footer class="border-t">
      <div class="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-6 md:flex-row md:items-center md:justify-between">
        <div class="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <Brand class="text-sm" />
          <span aria-hidden="true">·</span>
          <span>Stories worth talking to.</span>
        </div>
        <ThemeSwitcher />
      </div>
    </footer>
  </div>
);
