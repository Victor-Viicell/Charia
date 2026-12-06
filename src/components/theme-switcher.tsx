import { type Component } from "solid-js";

import { CloudSunIcon, MoonIcon, SunsetIcon, SunIcon } from "~/components/icons";
import { Button } from "~/components/ui/button";
import { THEMES, useTheme, type ThemeName } from "~/lib/theme";
import { cn } from "~/lib/utils";

export interface ThemeSwitcherProps {
  class?: string;
}

/** One glyph per flavour: the label row is gone, the icon says which one is in force. */
const GLYPHS: Record<ThemeName, Component<{ class?: string }>> = {
  latte: SunIcon,
  frappe: CloudSunIcon,
  macchiato: SunsetIcon,
  mocha: MoonIcon,
};

/**
 * The theme control, in one icon button (owner's call — the four labelled pills were a settings row
 * sitting under every page).
 *
 * It **shows the flavour you are in** and cycles to the next on each press, so the whole control is
 * 32px wide instead of four chips. The label names the current flavour *and* the one a press lands on,
 * so the cycle is not a guess for a screen reader.
 */
export function ThemeSwitcher(props: ThemeSwitcherProps) {
  const theme = useTheme();

  const current = () =>
    THEMES.find((flavor) => flavor.name === theme.theme()) ?? THEMES[0];

  const next = () => {
    const index = THEMES.findIndex((flavor) => flavor.name === current().name);
    return THEMES[(index + 1) % THEMES.length];
  };

  return (
    <Button
      type="button"
      size="icon"
      variant="ghost"
      class={cn(props.class)}
      aria-label={`Theme: ${current().label}. Switch to ${next().label}.`}
      title={`Theme: ${current().label}`}
      onClick={() => theme.setTheme(next().name)}
    >
      {(() => {
        const Glyph = GLYPHS[current().name];
        return <Glyph class="size-4" />;
      })()}
    </Button>
  );
}
