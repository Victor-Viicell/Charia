import { For } from "solid-js";

import { Button } from "~/components/ui/button";
import { useTheme } from "~/lib/theme";
import { cn } from "~/lib/utils";

export interface ThemeSwitcherProps {
  class?: string;
}

/** Compact flavor picker backed by the {@link useTheme} context. */
export function ThemeSwitcher(props: ThemeSwitcherProps) {
  const theme = useTheme();

  return (
    <div
      role="group"
      aria-label="Color theme"
      class={cn("flex flex-wrap gap-2", props.class)}
    >
      <For each={theme.themes}>
        {(flavor) => (
          <Button
            type="button"
            size="sm"
            variant={theme.theme() === flavor.name ? "default" : "outline"}
            aria-pressed={theme.theme() === flavor.name ? "true" : "false"}
            onClick={() => theme.setTheme(flavor.name)}
          >
            <span
              aria-hidden="true"
              class="grid size-3 shrink-0 place-items-center rounded-full ring-1 ring-foreground/30 ring-inset"
              style={{ "background-color": flavor.base }}
            >
              <span
                class="size-1.5 rounded-full"
                style={{ "background-color": flavor.accent }}
              />
            </span>
            {flavor.label}
          </Button>
        )}
      </For>
    </div>
  );
}
