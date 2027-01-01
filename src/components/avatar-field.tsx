import { type JSX } from "@solidjs/web";
import { Show, createEffect, createSignal, onSettled } from "solid-js";

import { BotIcon, EyeIcon, PlusIcon, type IconProps } from "~/components/icons";
import { ConfirmDialog } from "~/components/confirm-dialog";
import { ImageCropDialog } from "~/components/image-crop-dialog";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { isUploadableImage } from "~/lib/image";

export interface AvatarFieldProps {
  /** The cropped avatar file, held locally until the form is submitted. */
  file: File | null;
  onFileChange: (file: File | null) => void;
  /** Existing avatar URL, shown until a new file is picked. */
  currentUrl?: string | null;
  /** Called when the existing avatar is cleared. */
  onRemove?: () => void;
  /** Set false when the image is only an inherited default, not removable. */
  removable?: boolean;
  /** Disables the upload button, e.g. while the form is submitting. */
  disabled?: boolean;
  error?: string | null;
  onError?: (message: string | null) => void;
  /** Fallback icon shown when no avatar is set. Defaults to a bot icon. */
  icon?: (props: IconProps) => JSX.Element;
  /** Helper text next to the tile. */
  hint?: string;
  /** Label of the upload button once an image is set. */
  changeLabel?: string;
  /** Label of the upload button when no image is set. */
  uploadLabel?: string;
}

/**
 * Avatar picker shared by the bot and lorebook forms: preview a cropped square,
 * click it to view full size, and crop a newly chosen image before upload.
 */
export function AvatarField(props: AvatarFieldProps) {
  const [preview, setPreview] = createSignal<string | null>(null);
  const [cropSource, setCropSource] = createSignal<string | null>(null);
  const [viewerOpen, setViewerOpen] = createSignal(false);
  const [confirmRemoveOpen, setConfirmRemoveOpen] = createSignal(false);
  const [input, setInput] = createSignal<HTMLInputElement>();

  let previewUrl: string | null = null;
  let cropUrl: string | null = null;

  const replacePreview = (file: File | null) => {
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      previewUrl = null;
    }
    if (!file) {
      setPreview(null);
      return;
    }
    previewUrl = URL.createObjectURL(file);
    setPreview(previewUrl);
  };

  // Keep the preview in sync with the parent-controlled file (including clears
  // triggered by importing a file into the form).
  createEffect(
    () => props.file,
    (file) => replacePreview(file ?? null),
  );

  onSettled(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    if (cropUrl) URL.revokeObjectURL(cropUrl);
  });

  const closeCrop = () => {
    setCropSource(null);
    if (cropUrl) {
      URL.revokeObjectURL(cropUrl);
      cropUrl = null;
    }
  };

  const pickAvatar = (event: Event) => {
    const element = event.currentTarget as HTMLInputElement;
    const file = element.files?.[0];
    // Reset so picking the same file again still fires `change`.
    element.value = "";
    if (!file) return;

    props.onError?.(null);
    if (!isUploadableImage(file)) {
      props.onError?.("Choose an image file under 10 MB.");
      return;
    }

    if (cropUrl) URL.revokeObjectURL(cropUrl);
    cropUrl = URL.createObjectURL(file);
    setCropSource(cropUrl);
  };

  const acceptCrop = (blob: Blob) => {
    const file = new File([blob], "avatar.webp", { type: "image/webp" });
    closeCrop();
    props.onFileChange(file);
  };

  const clearAvatar = () => {
    props.onFileChange(null);
    if (props.currentUrl) props.onRemove?.();
    props.onError?.(null);
    const element = input();
    if (element) element.value = "";
  };

  const Icon = props.icon ?? BotIcon;
  const image = () => preview() ?? props.currentUrl ?? null;

  return (
    <div class="space-y-3">
      <div class="flex items-start gap-4">
        <Show
          when={image()}
          fallback={
            <div class="bg-muted text-muted-foreground grid size-20 shrink-0 place-items-center overflow-hidden rounded-lg">
              <Icon class="size-8" />
            </div>
          }
        >
          {(src) => (
            <button
              type="button"
              class="group focus-visible:ring-ring relative size-20 shrink-0 overflow-hidden rounded-lg focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
              aria-label="View avatar at full size"
              onClick={() => setViewerOpen(true)}
            >
              <img src={src()} alt="Avatar preview" class="size-full object-cover" />
              <span class="absolute inset-0 grid place-items-center bg-black/0 text-white opacity-0 transition-opacity group-hover:bg-black/40 group-hover:opacity-100 group-focus-visible:bg-black/40 group-focus-visible:opacity-100">
                <EyeIcon class="size-5" />
              </span>
            </button>
          )}
        </Show>

        <div class="min-w-0 flex-1 space-y-1 pt-0.5">
          <p class="text-sm font-medium">Avatar</p>
          <Show when={props.error}>
            {(message) => (
              <p class="text-destructive text-xs" role="alert">
                {message()}
              </p>
            )}
          </Show>
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={props.disabled}
          onClick={() => input()?.click()}
        >
          <PlusIcon class="size-4" />
          {image()
            ? (props.changeLabel ?? "Change image")
            : (props.uploadLabel ?? "Upload image")}
        </Button>
        <Show when={image() && (props.removable ?? true)}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={props.disabled}
            onClick={() => setConfirmRemoveOpen(true)}
          >
            Remove
          </Button>
        </Show>
      </div>

      <p class="text-muted-foreground text-xs">
        {props.hint ??
          "PNG, JPG, or WebP up to 10 MB. Cropped to a 512×512 square."}
      </p>

      <input
        ref={setInput}
        type="file"
        accept="image/*"
        class="sr-only"
        onChange={pickAvatar}
      />

      <ImageCropDialog
        open={cropSource() !== null}
        src={cropSource()}
        title="Crop avatar"
        description="Drag the image to frame it, scroll or pinch to zoom. The square is what readers see."
        onCancel={closeCrop}
        onConfirm={acceptCrop}
      />

      <Dialog open={viewerOpen()} onOpenChange={setViewerOpen}>
        <DialogContent class="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Avatar</DialogTitle>
          </DialogHeader>
          <Show when={image()}>
            {(src) => (
              <img
                src={src()}
                alt="Avatar full size"
                class="bg-muted aspect-square w-full rounded-lg object-cover"
              />
            )}
          </Show>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirmRemoveOpen()}
        onOpenChange={setConfirmRemoveOpen}
        title="Remove avatar?"
        description="This image will be removed. You can upload a new avatar later."
        confirmLabel="Remove avatar"
        busyLabel="Removing…"
        onConfirm={clearAvatar}
      />
    </div>
  );
}
