import { For, Show } from "solid-js";

import {
  ArrowDownIcon,
  ArrowUpIcon,
  CheckIcon,
  ChevronDownIcon,
  SlidersIcon,
} from "~/components/icons";
import { Button } from "~/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";

export type SortDirection = "asc" | "desc";

export interface SortOption {
  id: string;
  label: string;
}

export interface SortSelectProps {
  options: readonly SortOption[];
  /** Id of the active option. */
  value: string;
  onChange: (id: string) => void;
  /** Current sort direction. */
  direction: SortDirection;
  onDirectionChange: (direction: SortDirection) => void;
}

/** Full-width "Sort by" dropdown with a direction toggle beside it. */
export function SortSelect(props: SortSelectProps) {
  const current = () =>
    props.options.find((option) => option.id === props.value) ?? props.options[0]!;
  const ascending = () => props.direction === "asc";

  return (
    <div class="flex items-center gap-2">
      <DropdownMenu onAction={(id) => props.onChange(id as string)}>
        <DropdownMenuTrigger
          render={(partProps) => (
            <Button
              {...partProps}
              variant="outline"
              class="min-w-0 flex-1 justify-start gap-2 px-3"
            />
          )}
        >
          <span class="flex w-28 shrink-0 items-center gap-2">
            <SlidersIcon class="text-muted-foreground size-4 shrink-0" />
            <span class="text-muted-foreground truncate font-normal">Sort by</span>
          </span>
          <span class="bg-border h-5 w-px shrink-0" aria-hidden="true" />
          <span class="min-w-0 truncate">{current().label}</span>
          <ChevronDownIcon class="ml-auto size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" class="w-(--anchor-width) min-w-0">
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

      <Button
        variant="outline"
        size="icon"
        aria-label={ascending() ? "Sort descending" : "Sort ascending"}
        title={ascending() ? "Ascending" : "Descending"}
        onClick={() => props.onDirectionChange(ascending() ? "desc" : "asc")}
      >
        <Show when={ascending()} fallback={<ArrowDownIcon class="size-4" />}>
          <ArrowUpIcon class="size-4" />
        </Show>
      </Button>
    </div>
  );
}
