type HoverCardProps = ComponentProps<typeof SdkHoverCard>
import { type ComponentProps } from "@solidjs/web"
import {
  HoverCard as SdkHoverCard,
  HoverCardTrigger as SdkHoverCardTrigger,
  HoverCardContent as SdkHoverCardContent
} from "@ui-sdk/solid/hover-card"
import { omit } from "solid-js"

import { cn } from "~/lib/utils"
const HoverCard = (props: HoverCardProps) => <SdkHoverCard {...props} />
type HoverCardTriggerProps = Omit<
  ComponentProps<typeof SdkHoverCardTrigger>,
  "class"
> & {
  class?: string
}
const HoverCardTrigger = (props: HoverCardTriggerProps) => (
  <SdkHoverCardTrigger {...props} />
)
type HoverCardContentProps = Omit<
  ComponentProps<typeof SdkHoverCardContent>,
  "class"
> & {
  class?: string
}
const HoverCardContent = (props: HoverCardContentProps) => {
  const others = omit(props, "class", "children")
  return (
    <>
      <SdkHoverCardContent
        class={cn(
          "w-64 rounded-lg bg-popover p-2.5 text-sm text-popover-foreground shadow-md ring-1 ring-foreground/10 duration-100 data-ending-style:animate-out data-ending-style:fade-out-0 data-ending-style:zoom-out-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 z-50 origin-(--transform-origin) outline-hidden",
          props.class
        )}
        {...others}
      >
        {props.children}
      </SdkHoverCardContent>
    </>
  )
}
export { HoverCard, HoverCardContent, HoverCardTrigger }
