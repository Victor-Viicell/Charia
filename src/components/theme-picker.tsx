import { For, Show } from "solid-js";

import { CheckIcon } from "~/components/icons";
import { THEMES, useTheme } from "~/lib/theme";
import { cn } from "~/lib/utils";

/** Theme cards that apply a Catppuccin flavor immediately. */
export function ThemePicker() {
  const theme = useTheme();

  return (
    <div class="grid gap-3 sm:grid-cols-2">
      <For each={THEMES}>
        {(flavor) => {
          const active = () => theme.theme() === flavor.name;
          return (
            <button
              type="button"
              aria-pressed={active() ? "true" : "false"}
              onClick={() => theme.setTheme(flavor.name)}
              class={cn(
                "hover:bg-muted/50 flex items-center gap-3 rounded-lg border p-3 text-left transition-colors",
                "focus-visible:ring-ring/50 outline-none focus-visible:ring-3",
                active() ? "border-primary ring-primary/30 ring-2" : "border-border",
              )}
            >
              <span
                class="size-8 shrink-0 rounded-full border"
                style={{
                  "background-color": flavor.base,
                  "border-color": flavor.accent,
                }}
              />
              <span class="min-w-0 flex-1">
                <span class="block text-sm font-medium">{flavor.label}</span>
                <span class="text-muted-foreground block text-xs">
                  {flavor.isDark ? "Dark" : "Light"}
                </span>
              </span>
              <Show when={active()}>
                <CheckIcon class="text-primary size-4" />
              </Show>
            </button>
          );
        }}
      </For>
    </div>
  );
}
