import { type JSX } from "@solidjs/web";
import { For, Show } from "solid-js";

import { CheckIcon, ChevronDownIcon } from "~/components/icons";
import { Button } from "~/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { cn } from "~/lib/utils";

export interface DropdownSelectOption {
  id: string;
  label: string;
}

export interface DropdownSelectProps {
  id?: string;
  /** Muted leading label inside the trigger, like "Sort by" in search. */
  label: string;
  icon?: JSX.Element;
  value: string;
  options: readonly DropdownSelectOption[];
  onChange: (id: string) => void;
  class?: string;
  ariaLabel?: string;
  align?: "start" | "end" | "center";
}

/** Outlined dropdown selector matching the search/filter Sort by control. */
export function DropdownSelect(props: DropdownSelectProps) {
  const current = () =>
    props.options.find((option) => option.id === props.value) ??
    props.options[0];

  return (
    <DropdownMenu onAction={(id) => props.onChange(String(id))}>
      <DropdownMenuTrigger
        render={(partProps) => (
          <Button
            {...partProps}
            id={props.id}
            variant="outline"
            aria-label={props.ariaLabel ?? props.label}
            class={cn("min-w-0 justify-start gap-2 px-3", props.class)}
          />
        )}
      >
        <span class="flex shrink-0 items-center gap-2">
          {props.icon}
          <span class="text-muted-foreground truncate font-normal">
            {props.label}
          </span>
        </span>
        <span class="bg-border h-5 w-px shrink-0" aria-hidden="true" />
        <span class="min-w-0 truncate">{current()?.label}</span>
        <ChevronDownIcon class="ml-auto size-4 shrink-0" />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align={props.align ?? "start"}
        class="w-(--anchor-width) min-w-0"
      >
        <For each={props.options}>
          {(option) => (
            <DropdownMenuItem value={option.id} class="justify-between">
              {option.label}
              <Show when={props.value === option.id}>
                <CheckIcon class="size-5" />
              </Show>
            </DropdownMenuItem>
          )}
        </For>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
