import { Show } from "solid-js";
import { type JSX } from "@solidjs/web";

import { SearchIcon, XIcon } from "~/components/icons";
import { cn } from "~/lib/utils";

export interface SearchFieldProps {
  value: string;
  onValueChange: (value: string) => void;
  /** Accessible name for the input. */
  ariaLabel: string;
  /** Visible label shown inside the field, before the input. */
  label?: string;
  placeholder?: string;
  /** Shortcut hint rendered on the trailing edge (e.g. `⌘K`). */
  shortcut?: string;
  id?: string;
  class?: string;
  inputClass?: string;
  /** Extra attributes for the underlying input. */
  inputProps?: JSX.InputHTMLAttributes<HTMLInputElement>;
  onKeyDown?: (event: KeyboardEvent) => void;
  onFocus?: (event: FocusEvent) => void;
}

/** Search field with an inline label, clear button, and shortcut hint. */
export function SearchField(props: SearchFieldProps) {
  return (
    <div
      class={cn(
        "flex h-10 items-center gap-2 rounded-lg border border-input bg-transparent px-3 text-sm transition-colors focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 dark:bg-input/30",
        props.class,
      )}
    >
      <span
        class={cn(
          "flex shrink-0 items-center gap-2",
          props.label && "w-28",
        )}
      >
        <SearchIcon class="text-muted-foreground size-4 shrink-0" />
        <Show when={props.label}>
          <span class="text-muted-foreground truncate">{props.label}</span>
        </Show>
      </span>
      <Show when={props.label}>
        <span class="bg-border h-5 w-px shrink-0" aria-hidden="true" />
      </Show>
      <input
        {...props.inputProps}
        id={props.id}
        value={props.value}
        onInput={(event) => props.onValueChange(event.currentTarget.value)}
        onKeyDown={props.onKeyDown}
        onFocus={props.onFocus}
        placeholder={props.placeholder}
        aria-label={props.ariaLabel}
        autocomplete="off"
        class={cn(
          "min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground",
          props.inputClass,
        )}
      />
      <Show when={props.value}>
        <button
          type="button"
          aria-label="Clear search"
          class="bg-muted text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 grid size-5 shrink-0 place-items-center rounded-full transition-colors focus-visible:ring-2 focus-visible:outline-none"
          onClick={() => props.onValueChange("")}
        >
          <XIcon class="size-3" />
        </button>
      </Show>
      <Show when={props.shortcut && !props.value}>
        <kbd class="text-muted-foreground hidden shrink-0 items-center rounded-md border px-1.5 py-0.5 text-[0.65rem] font-medium md:inline-flex">
          {props.shortcut}
        </kbd>
      </Show>
    </div>
  );
}
