import { For } from "solid-js";

import { PlusIcon } from "~/components/icons";
import { cn } from "~/lib/utils";

export interface SuggestionChip {
  label: string;
  onSelect: () => void;
  active?: boolean;
}

export interface SuggestionChipsProps {
  suggestions: SuggestionChip[];
  class?: string;
  ariaLabel?: string;
}

/** Horizontally scrolling row of "+ Label" suggestion chips. */
export function SuggestionChips(props: SuggestionChipsProps) {
  return (
    <div
      class={cn(
        "scrollbar-none flex w-full min-w-0 max-w-full items-center gap-2 overflow-x-auto pb-0.5",
        props.class,
      )}
      role="group"
      aria-label={props.ariaLabel}
    >
      <For each={props.suggestions}>
        {(suggestion) => (
          <button
            type="button"
            class={cn(
              "border-border text-foreground/90 hover:bg-muted inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium transition-colors",
              suggestion.active &&
                "border-primary/40 bg-primary/10 text-primary hover:bg-primary/15",
            )}
            aria-pressed={suggestion.active ? "true" : undefined}
            onClick={() => suggestion.onSelect()}
          >
            <PlusIcon class="size-3" />
            {suggestion.label}
          </button>
        )}
      </For>
    </div>
  );
}
