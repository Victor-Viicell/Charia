import type { ComponentProps } from "@solidjs/web"
import {
  OTPInput as SdkOTPInput,
  OTPInputGroup as SdkOTPInputGroup,
  OTPInputSlot as SdkOTPInputSlot,
  OTPInputSeparator as SdkOTPInputSeparator
} from "@ui-sdk/solid/otp-input"

import { cn } from "~/lib/utils"

export function InputOTP(
  props: Omit<ComponentProps<typeof SdkOTPInput>, "class"> & { class?: string }
) {
  return (
    <SdkOTPInput
      {...props}
      class={cn(
        "gap-2 flex items-center gap-2 has-disabled:opacity-50",
        props.class
      )}
    />
  )
}

export function InputOTPGroup(
  props: Omit<ComponentProps<typeof SdkOTPInputGroup>, "class"> & {
    class?: string
  }
) {
  return (
    <SdkOTPInputGroup
      {...props}
      class={cn("rounded-lg has-aria-invalid:border-destructive has-aria-invalid:ring-3 has-aria-invalid:ring-destructive/20 dark:has-aria-invalid:ring-destructive/40 flex items-center", props.class)}
    />
  )
}

export function InputOTPSlot(
  props: Omit<ComponentProps<typeof SdkOTPInputSlot>, "class"> & {
    class?: string
  }
) {
  return (
    <SdkOTPInputSlot
      {...props}
      class={cn(
        "size-8 border-y border-r border-input text-sm transition-all outline-none first:rounded-l-lg first:border-l last:rounded-r-lg aria-invalid:border-destructive dark:bg-input/30 data-active:border-ring data-active:ring-3 data-active:ring-ring/50 data-active:aria-invalid:border-destructive data-active:aria-invalid:ring-destructive/20 dark:data-active:aria-invalid:ring-destructive/40 relative flex items-center justify-center data-fake-caret:after:absolute data-fake-caret:after:h-4 data-fake-caret:after:w-px data-fake-caret:after:animate-caret-blink data-fake-caret:after:bg-current data-active:z-10",
        props.class
      )}
    />
  )
}

export function InputOTPSeparator(
  props: Omit<ComponentProps<typeof SdkOTPInputSeparator>, "class"> & {
    class?: string
  }
) {
  return (
    <SdkOTPInputSeparator
      {...props}
      class={cn("[&_svg:not([class*='size-'])]:size-4", props.class)}
    />
  )
}
