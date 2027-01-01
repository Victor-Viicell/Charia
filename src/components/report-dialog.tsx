import { For, Show, createEffect, createSignal, onSettled } from "solid-js";

import { CheckIcon, FlagIcon, PlusIcon, XIcon } from "~/components/icons";
import { LabeledField } from "~/components/form-field";
import { Button, buttonVariants } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { RadioGroup, RadioGroupItem } from "~/components/ui/radio-group";
import { Textarea } from "~/components/ui/textarea";
import { useAuth } from "~/lib/auth";
import { deleteUpload } from "~/lib/content";
import { isUploadableImage, toWebpFile } from "~/lib/image";
import {
  REPORT_REASONS,
  submitReport,
  type ReportImage,
  type ReportReason,
  type ReportTargetType,
} from "~/lib/reports";
import { uploadFiles } from "~/lib/uploadthing";

export interface ReportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  targetType: ReportTargetType;
  targetId: string;
  /** Human-readable name of what is being reported. */
  targetName: string;
  /** Noun shown in the title, e.g. "bot", "lorebook", "user", "comment". */
  targetLabel: string;
}

/** Modal for reporting a bot, lorebook, user, tag, or comment to moderators. */
export function ReportDialog(props: ReportDialogProps) {
  const auth = useAuth();

  const [reason, setReason] = createSignal<ReportReason | null>(null);
  const [details, setDetails] = createSignal("");
  const [submitting, setSubmitting] = createSignal(false);
  const [submitted, setSubmitted] = createSignal(false);
  const [duplicate, setDuplicate] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  const [images, setImages] = createSignal<
    { file: File; preview: string }[]
  >([]);
  const [imageError, setImageError] = createSignal<string | null>(null);
  const [imageInput, setImageInput] = createSignal<HTMLInputElement>();
  let previewUrls: string[] = [];

  const clearImages = () => {
    for (const url of previewUrls) URL.revokeObjectURL(url);
    previewUrls = [];
    setImages([]);
    setImageError(null);
  };

  onSettled(() => () => {
    for (const url of previewUrls) URL.revokeObjectURL(url);
    previewUrls = [];
  });

  const addImages = (list: FileList | null) => {
    if (!list) return;
    setImageError(null);
    const room = 4 - images().length;
    const incoming = Array.from(list);
    const accepted: { file: File; preview: string }[] = [];
    let rejected = 0;
    for (const file of incoming) {
      if (accepted.length >= room) break;
      if (!isUploadableImage(file)) {
        rejected += 1;
        continue;
      }
      const preview = URL.createObjectURL(file);
      previewUrls.push(preview);
      accepted.push({ file, preview });
    }
    if (rejected > 0) {
      setImageError("Only images up to 10 MB can be attached.");
    } else if (incoming.length > room) {
      setImageError("You can attach up to 4 images.");
    }
    if (accepted.length > 0) {
      setImages((current) => [...current, ...accepted]);
    }
  };

  const removeImage = (preview: string) => {
    URL.revokeObjectURL(preview);
    previewUrls = previewUrls.filter((url) => url !== preview);
    setImages((current) => current.filter((image) => image.preview !== preview));
  };

  createEffect(
    () => props.open,
    (open) => {
      if (open) {
        setReason(null);
        setDetails("");
        setSubmitting(false);
        setSubmitted(false);
        setDuplicate(false);
        setError(null);
        clearImages();
      }
    },
  );

  const submit = async () => {
    const chosen = reason();
    if (!chosen || submitting()) return;
    setSubmitting(true);
    setError(null);
    let uploadedKeys: string[] = [];
    try {
      let uploadedImages: ReportImage[] = [];
      if (images().length > 0) {
        const files = await Promise.all(
          images().map(async ({ file }) => {
            try {
              return await toWebpFile(file, 1600, 0.85);
            } catch {
              return file;
            }
          }),
        );
        const uploaded = await uploadFiles("reportImage", { files });
        uploadedKeys = uploaded.map((file) => file.key);
        uploadedImages = uploaded.map((file) => ({
          url: file.ufsUrl,
          key: file.key,
        }));
      }
      const result = await submitReport({
        targetType: props.targetType,
        targetId: props.targetId,
        reason: chosen,
        details: details().trim(),
        images: uploadedImages,
      });
      setDuplicate(result.duplicate);
      setSubmitted(true);
      clearImages();
    } catch (cause) {
      for (const key of uploadedKeys) void deleteUpload(key);
      setError(
        cause instanceof Error ? cause.message : "Could not send the report.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent class="sm:max-w-md">
        <Show
          when={!submitted()}
          fallback={
            <>
              <DialogHeader>
                <span class="bg-primary/10 text-primary mb-1 grid size-10 place-items-center rounded-full">
                  <CheckIcon class="size-5" />
                </span>
                <DialogTitle>
                  {duplicate() ? "Already reported" : "Report submitted"}
                </DialogTitle>
                <DialogDescription>
                  <Show
                    when={duplicate()}
                    fallback={
                      <>
                        Thanks — our moderators will review{" "}
                        <span class="text-foreground font-medium">
                          {props.targetName}
                        </span>{" "}
                        and take action if it breaks the community guidelines.
                      </>
                    }
                  >
                    You already have an open report for{" "}
                    <span class="text-foreground font-medium">
                      {props.targetName}
                    </span>
                    . We'll review it soon.
                  </Show>
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button type="button" onClick={() => props.onOpenChange(false)}>
                  Done
                </Button>
              </DialogFooter>
            </>
          }
        >
          <DialogHeader>
            <span class="bg-destructive/10 text-destructive mb-1 grid size-10 place-items-center rounded-full">
              <FlagIcon class="size-5" />
            </span>
            <DialogTitle>Report {props.targetLabel}</DialogTitle>
            <DialogDescription>
              Tell us what's wrong with{" "}
              <span class="text-foreground font-medium">
                {props.targetName}
              </span>
              . Reports are confidential and reviewed by moderators.
            </DialogDescription>
          </DialogHeader>

          <Show
            when={auth.isAuthenticated()}
            fallback={
              <div class="space-y-3">
                <p class="text-muted-foreground text-sm">
                  Sign in so we can review your report and follow up.
                </p>
                <DialogFooter>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => props.onOpenChange(false)}
                  >
                    Cancel
                  </Button>
                  <a href="/login" class={buttonVariants()}>
                    Sign in
                  </a>
                </DialogFooter>
              </div>
            }
          >
            <form
              class="space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                void submit();
              }}
            >
              <div class="space-y-1.5">
                <p class="text-sm font-medium">Reason</p>
                <RadioGroup
                  value={reason()}
                  onValueChange={(value) =>
                    setReason(value as ReportReason | null)
                  }
                  class="gap-1"
                >
                  <For each={REPORT_REASONS}>
                    {(option) => (
                      <label class="hover:bg-muted/60 flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-sm transition-colors">
                        <RadioGroupItem
                          value={option.id}
                          id={`report-reason-${option.id}`}
                        />
                        {option.label}
                      </label>
                    )}
                  </For>
                </RadioGroup>
              </div>

              <LabeledField
                id="report-details"
                label="Details (optional)"
                hint="Anything that helps moderators review this report."
              >
                <Textarea
                  id="report-details"
                  rows={3}
                  maxlength={1000}
                  value={details()}
                  onInput={(event) => setDetails(event.currentTarget.value)}
                  placeholder="Add context…"
                />
              </LabeledField>

              <div class="space-y-2">
                <div class="flex items-center justify-between gap-2">
                  <p class="text-sm font-medium">Screenshots (optional)</p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={images().length >= 4 || submitting()}
                    onClick={() => imageInput()?.click()}
                  >
                    <PlusIcon class="size-4" />
                    Add images
                  </Button>
                </div>
                <input
                  ref={setImageInput}
                  type="file"
                  accept="image/*"
                  multiple
                  class="sr-only"
                  onChange={(event) => {
                    addImages(event.currentTarget.files);
                    event.currentTarget.value = "";
                  }}
                />
                <Show when={images().length > 0}>
                  <div class="grid grid-cols-3 gap-2">
                    <For each={images()}>
                      {(image) => (
                        <div class="relative aspect-square overflow-hidden rounded-lg border">
                          <img
                            src={image.preview}
                            alt="Report attachment preview"
                            class="size-full object-cover"
                          />
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            aria-label="Remove image"
                            class="absolute top-1 right-1 size-6 p-0"
                            onClick={() => removeImage(image.preview)}
                          >
                            <XIcon class="size-3.5" />
                          </Button>
                        </div>
                      )}
                    </For>
                  </div>
                </Show>
                <Show when={imageError()}>
                  {(message) => (
                    <p class="text-destructive text-xs" role="alert">
                      {message()}
                    </p>
                  )}
                </Show>
                <p class="text-muted-foreground text-xs">
                  Up to 4 images. Metadata is stripped before upload.
                </p>
              </div>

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
                  onClick={() => props.onOpenChange(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={submitting() || !reason()}>
                  {submitting() ? "Sending…" : "Submit report"}
                </Button>
              </DialogFooter>
            </form>
          </Show>
        </Show>
      </DialogContent>
    </Dialog>
  );
}
