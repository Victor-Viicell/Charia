import { type ComponentProps } from "@solidjs/web"
import {
  ImageCropper as SdkImageCropper,
  ImageCropperGrid as SdkGrid,
  ImageCropperImage as SdkImage,
  ImageCropperSelection as SdkSelection,
  ImageCropperViewport as SdkViewport,
  ImageCropperZoom as SdkZoom,
} from "@ui-sdk/solid/image-cropper"
import { omit } from "solid-js"

import { cn } from "~/lib/utils"

/** The SDK parts accept state-based classes; we only ever pass strings. */
function cls(value: unknown, extra: string): string {
  return cn(extra, typeof value === "string" ? value : undefined)
}

const ImageCropper = (props: ComponentProps<typeof SdkImageCropper>) => {
  const rest = omit(props, "class")
  return (
    <SdkImageCropper
      {...rest}
      class={cls(props.class, "flex flex-col gap-3")}
    />
  )
}

const ImageCropperViewport = (props: ComponentProps<typeof SdkViewport>) => {
  const rest = omit(props, "class")
  return (
    <SdkViewport
      {...rest}
      class={cls(
        props.class,
        "bg-muted ring-border relative mx-auto aspect-square w-full max-w-80 overflow-hidden rounded-lg ring-1"
      )}
    />
  )
}

const ImageCropperImage = (props: ComponentProps<typeof SdkImage>) => {
  const rest = omit(props, "class")
  return <SdkImage {...rest} class={cls(props.class, "select-none")} />
}

const ImageCropperSelection = (props: ComponentProps<typeof SdkSelection>) => {
  const rest = omit(props, "class")
  return (
    <SdkSelection
      {...rest}
      class={cls(props.class, "ring-1 ring-white/70")}
    />
  )
}

const ImageCropperGrid = (props: ComponentProps<typeof SdkGrid>) => {
  const rest = omit(props, "class", "children")
  return (
    <SdkGrid {...rest} class={cls(props.class, "pointer-events-none")}>
      <div class="absolute inset-y-0 left-1/3 w-px bg-white/20" />
      <div class="absolute inset-y-0 left-2/3 w-px bg-white/20" />
      <div class="absolute inset-x-0 top-1/3 h-px bg-white/20" />
      <div class="absolute inset-x-0 top-2/3 h-px bg-white/20" />
    </SdkGrid>
  )
}

const ImageCropperZoom = (props: ComponentProps<typeof SdkZoom>) => {
  const rest = omit(props, "class")
  return (
    <SdkZoom
      {...rest}
      class={cls(props.class, "w-full cursor-pointer accent-primary")}
    />
  )
}

export {
  ImageCropper,
  ImageCropperGrid,
  ImageCropperImage,
  ImageCropperSelection,
  ImageCropperViewport,
  ImageCropperZoom,
}
