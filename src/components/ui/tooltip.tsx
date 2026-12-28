type TooltipProps = ComponentProps<typeof SdkTooltip>
import { type ComponentProps } from "@solidjs/web"
import {
  Tooltip as SdkTooltip,
  TooltipTrigger as SdkTooltipTrigger,
  TooltipContent as SdkTooltipContent,
  TooltipArrow as SdkTooltipArrow
} from "@ui-sdk/solid/tooltip"
import { omit } from "solid-js"

import { cn } from "~/lib/utils"
const Tooltip = (props: TooltipProps) => <SdkTooltip {...props} />
type TooltipTriggerProps = Omit<
  ComponentProps<typeof SdkTooltipTrigger>,
  "class"
> & {
  class?: string
}
const TooltipTrigger = (props: TooltipTriggerProps) => (
  <SdkTooltipTrigger {...props} />
)
type TooltipContentProps = Omit<
  ComponentProps<typeof SdkTooltipContent>,
  "class"
> & {
  class?: string
}
const TooltipContent = (props: TooltipContentProps) => {
  const others = omit(props, "class", "children")
  return (
    <>
      <SdkTooltipContent
        class={cn(
          "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs has-data-[slot=kbd]:pr-1.5 data-ending-style:animate-out data-ending-style:fade-out-0 data-ending-style:zoom-out-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 **:data-[slot=kbd]:relative **:data-[slot=kbd]:isolate **:data-[slot=kbd]:z-50 **:data-[slot=kbd]:rounded-sm data-[state=delayed-open]:animate-in data-[state=delayed-open]:fade-in-0 data-[state=delayed-open]:zoom-in-95 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 z-50 w-fit max-w-xs origin-(--transform-origin) bg-foreground text-background",
          props.class
        )}
        {...others}
      >
        {props.children}
        <SdkTooltipArrow class="bg-foreground fill-foreground z-50 size-2.5 rotate-45 rounded-[2px] data-[side=top]:-bottom-1 data-[side=bottom]:-top-1 data-[side=left]:-right-1 data-[side=right]:-left-1" />
      </SdkTooltipContent>
    </>
  )
}
export { Tooltip, TooltipContent, TooltipTrigger }
