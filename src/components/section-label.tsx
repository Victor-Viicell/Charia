import { type JSX } from "@solidjs/web";
import { Show } from "solid-js";

import { cn } from "~/lib/utils";

export interface SectionLabelProps {
  title: string;
  /** Right-aligned content, e.g. a result count or a small action. */
  children?: JSX.Element;
  class?: string;
}

/** Section heading row shared by the browse, search, and home feeds. */
export function SectionLabel(props: SectionLabelProps) {
  return (
    <div class={cn("flex items-center justify-between gap-4", props.class)}>
      <h2 class="font-semibold tracking-tight">{props.title}</h2>
      <Show when={props.children}>
        <div class="flex items-center gap-3">{props.children}</div>
      </Show>
    </div>
  );
}
