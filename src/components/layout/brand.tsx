import { Show } from "solid-js";

import markUrl from "~/assets/Asset-3charia-logo.svg";
import wordmarkOnLightUrl from "~/assets/Asset-2charia-text-logo-dark.svg";
import wordmarkOnDarkUrl from "~/assets/Asset-1charia-text-logo.svg";
import { cn } from "~/lib/utils";

export interface BrandProps {
  class?: string;
  /** Hide the "Charia" wordmark, showing only the logo mark. */
  showName?: boolean;
}

/** The full identity: the mark and the wordmark, inked for the active theme. */
export function Wordmark(props: { class?: string }) {
  return (
    <span role="img" aria-label="Charia" class={cn("inline-flex items-center", props.class)}>
      <img src={wordmarkOnLightUrl} alt="" class="h-full w-auto dark:hidden" />
      <img src={wordmarkOnDarkUrl} alt="" class="hidden h-full w-auto dark:block" />
    </span>
  );
}

/**
 * Wordmark that always links to the site root.
 *
 * The identity ships as two wordmark files — one inked for light flavours, one for dark — so the
 * theme picks the readable one at render time instead of forcing a single fixed colour.
 */
export function Brand(props: BrandProps) {
  return (
    <a
      href="/"
      aria-label="Charia home"
      class={cn("group flex items-center gap-2", props.class)}
    >
      <img
        src={markUrl}
        alt=""
        class="size-9 shrink-0 transition-transform group-hover:scale-105"
      />
      <Show when={props.showName !== false}>
        <Wordmark class="h-5" />
      </Show>
    </a>
  );
}
