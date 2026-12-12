import { cropImage, type ImageCrop } from "@ui-sdk/solid/image";
import { Show, createEffect, createSignal } from "solid-js";

import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import {
  ImageCropper,
  ImageCropperGrid,
  ImageCropperImage,
  ImageCropperSelection,
  ImageCropperViewport,
  ImageCropperZoom,
} from "~/components/ui/image-cropper";

export interface ImageCropDialogProps {
  open: boolean;
  /** Object URL of the image being cropped. */
  src: string | null;
  title?: string;
  description?: string;
  /** Locked aspect ratio of the crop window. `1` is a square avatar. */
  aspectRatio?: number;
  /** Exported width in pixels; height follows from `aspectRatio`. */
  outputSize?: number;
  /** WebP quality, 0–1. */
  quality?: number;
  onCancel: () => void;
  /** Receives the cropped, re-encoded WebP. */
  onConfirm: (blob: Blob) => void;
}

/**
 * Avatar cropper built on the UI SDK's `ImageCropper` in frame mode: the image
 * is panned and zoomed under a fixed crop frame, which keeps the result square
 * regardless of whether the source is portrait, landscape, or square.
 */
export function ImageCropDialog(props: ImageCropDialogProps) {
  const [crop, setCrop] = createSignal<ImageCrop>();
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);

  // Start from a fresh default crop whenever a new image is opened.
  createEffect(
    () => props.src,
    () => {
      setCrop(undefined);
      setBusy(false);
      setError(null);
    },
  );

  const confirm = async () => {
    const src = props.src;
    const current = crop();
    if (!src || !current) {
      setError("Position the crop before confirming.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const file = await cropImage(src, current, {
        type: "image/webp",
        quality: props.quality ?? 0.85,
        width: props.outputSize ?? 512,
      });
      props.onConfirm(file);
    } catch {
      setError("Could not crop that image. Please try another.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={props.open}
      onOpenChange={(open) => {
        if (!open && !busy()) props.onCancel();
      }}
    >
      <DialogContent class="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{props.title ?? "Crop image"}</DialogTitle>
          <DialogDescription>
            {props.description ??
              "Drag the image to frame it and zoom in. The square is what people see."}
          </DialogDescription>
        </DialogHeader>

        <Show when={props.open && props.src}>
          {(src) => (
            <ImageCropper
              aria-label={props.title ?? "Crop image"}
              src={src()}
              mode="frame"
              aspectRatio={props.aspectRatio ?? 1}
              maxZoom={5}
              crop={crop()}
              onCropChange={(next) => setCrop(next)}
            >
              <ImageCropperViewport>
                <ImageCropperImage alt="Image to crop" />
                <ImageCropperSelection />
                <ImageCropperGrid />
              </ImageCropperViewport>
              <ImageCropperZoom aria-label="Zoom" />
            </ImageCropper>
          )}
        </Show>

        <Show when={error()}>
          {(message) => (
            <p class="text-destructive text-sm" role="alert">
              {message()}
            </p>
          )}
        </Show>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={busy()}
            onClick={props.onCancel}
          >
            Cancel
          </Button>
          <Button
            type="button"
            disabled={busy() || !crop()}
            onClick={() => void confirm()}
          >
            {busy() ? "Cropping…" : "Use this image"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
