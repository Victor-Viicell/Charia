import { Show } from "solid-js";

import { DropdownSelect } from "~/components/dropdown-select";
import { ArrowDownIcon, ArrowUpIcon, SlidersIcon } from "~/components/icons";
import { Button } from "~/components/ui/button";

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
  const ascending = () => props.direction === "asc";

  return (
    <div class="flex items-center gap-2">
      <DropdownSelect
        label="Sort by"
        icon={<SlidersIcon class="text-muted-foreground size-4 shrink-0" />}
        value={props.value}
        options={props.options}
        onChange={props.onChange}
        class="flex-1"
      />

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
