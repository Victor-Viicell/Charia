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
              class="size-3 rounded-full ring-1 ring-black/10"
              style={{ "background-color": flavor.accent }}
            />
            {flavor.label}
          </Button>
        )}
      </For>
    </div>
  );
}
