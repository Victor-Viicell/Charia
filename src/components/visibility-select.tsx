import { For } from "solid-js";

import { EyeIcon } from "~/components/icons";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import type { Visibility } from "~/lib/schemas";

export const VISIBILITY_OPTIONS: { value: Visibility; label: string }[] = [
  { value: "public", label: "Public — listed in the catalog" },
  { value: "unlisted", label: "Unlisted — only people with the link" },
  { value: "private", label: "Private — only you" },
];

export interface VisibilitySelectProps {
  id: string;
  value: Visibility;
  onChange: (value: Visibility) => void;
}

/** Themed dropdown for the Public / Unlisted / Private choice. */
export function VisibilitySelect(props: VisibilitySelectProps) {
  return (
    <Select
      value={props.value}
      onValueChange={(value) => {
        if (value) props.onChange(value as Visibility);
      }}
      items={VISIBILITY_OPTIONS}
    >
      <SelectTrigger
        id={props.id}
        aria-label="Visibility"
        class="h-10 w-full justify-start gap-2 rounded-lg px-3 font-normal data-[size=default]:h-10"
      >
        <span class="text-muted-foreground flex w-28 shrink-0 items-center gap-2">
          <EyeIcon class="size-4 shrink-0" />
          <span class="truncate">Visibility</span>
        </span>
        <span class="bg-border h-5 w-px shrink-0" aria-hidden="true" />
        <SelectValue class="min-w-0 truncate" />
      </SelectTrigger>
      <SelectContent>
        <For each={VISIBILITY_OPTIONS}>
          {(option) => (
            <SelectItem value={option.value} label={option.label}>
              {option.label}
            </SelectItem>
          )}
        </For>
      </SelectContent>
    </Select>
  );
}
