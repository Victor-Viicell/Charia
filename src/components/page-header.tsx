import { Show } from "solid-js";
import { type JSX } from "@solidjs/web";

import { cn } from "~/lib/utils";

export interface PageHeaderProps {
  title: string;
  description?: string;
  children?: JSX.Element;
  class?: string;
}

/** Shared page title block with an optional actions slot. */
export function PageHeader(props: PageHeaderProps) {
  return (
    <div
      class={cn(
        "mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between",
        props.class,
      )}
    >
      <div class="min-w-0 space-y-1">
        <h1 class="text-2xl font-semibold tracking-tight">{props.title}</h1>
        <Show when={props.description}>
          <p class="text-muted-foreground text-sm">{props.description}</p>
        </Show>
      </div>
      <Show when={props.children}>
        <div class="flex flex-wrap items-center gap-2">{props.children}</div>
      </Show>
    </div>
  );
}
