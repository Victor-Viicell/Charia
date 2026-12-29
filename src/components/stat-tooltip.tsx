import { type JSX } from "@solidjs/web";

import { Tooltip, TooltipContent, TooltipTrigger } from "~/components/ui/tooltip";
import { cn } from "~/lib/utils";

/** Inline icon/count with a consistent hover tooltip label. */
export function StatTooltip(props: {
  label: string;
  class?: string;
  ariaLabel?: string;
  children: JSX.Element;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={(triggerProps) => (
          <span
            {...triggerProps}
            class={cn("inline-flex cursor-help items-center gap-1", props.class)}
            aria-label={props.ariaLabel ?? props.label}
          >
            {props.children}
          </span>
        )}
      />
      <TooltipContent side="top">{props.label}</TooltipContent>
    </Tooltip>
  );
}
