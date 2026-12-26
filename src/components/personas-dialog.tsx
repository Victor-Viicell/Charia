import {
  For,
  Show,
  createEffect,
  createSignal,
  onSettled,
} from "solid-js";

import { ConfirmDialog } from "~/components/confirm-dialog";
import { ImageCropDialog } from "~/components/image-crop-dialog";
import { SuggestionChips } from "~/components/suggestion-chips";
import {
  ArrowLeftIcon,
  CameraIcon,
  CheckIcon,
  PencilIcon,
  PlusIcon,
  TrashIcon,
  UserIcon,
} from "~/components/icons";
import { Avatar, AvatarFallback, AvatarImage } from "~/components/ui/avatar";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { Switch } from "~/components/ui/switch";
import { Textarea } from "~/components/ui/textarea";
import { useAuth } from "~/lib/auth";
import { DESCRIPTION_SUGGESTIONS } from "~/lib/character-templates";
import { deleteUpload } from "~/lib/content";
import { isUploadableImage } from "~/lib/image";
import {
  addPersona,
  editPersona,
  loadPersonas,
  personas,
  removePersona,
} from "~/lib/personas";
import { personaFormSchema, type Persona } from "~/lib/schemas";
import { uploadFiles } from "~/lib/uploadthing";

const DESCRIPTION_MAX = 625;

/** The character sections from the bot description suggestions. */
const CHARACTER_SNIPPETS = DESCRIPTION_SUGGESTIONS.filter(
  (suggestion) => suggestion.group === "character",
);

export interface PersonasDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** When given, choosing a persona row applies it. */
  onSelect?: (persona: Persona) => void;
  /** Currently selected persona id, to highlight its row. */
  selectedId?: string | null;
  /** Called after a persona is deleted, e.g. to clear a stale selection. */
  onDeleted?: (id: string) => void;
  /** Called after a persona is created or edited. */
  onSaved?: (persona: Persona) => void;
}

/**
 * Shared personas manager styled as a compact sheet: a list screen with
 * Add Persona, and a new/edit screen with avatar, description templates and
 * the default switch. Used from the profile page and session settings.
 */
export function PersonasDialog(props: PersonasDialogProps) {
  const auth = useAuth();

  const [view, setView] = createSignal<"list" | "form">("list");
  const [loading, setLoading] = createSignal(false);
  const [loadError, setLoadError] = createSignal<string | null>(null);
  const [saving, setSaving] = createSignal(false);
  const [saveError, setSaveError] = createSignal<string | null>(null);
  const [pendingDelete, setPendingDelete] = createSignal<Persona | null>(null);

  const [editingId, setEditingId] = createSignal<string | null>(null);
  const [name, setName] = createSignal("");
  const [description, setDescription] = createSignal("");
  const [isDefault, setIsDefault] = createSignal(false);
  const [errors, setErrors] = createSignal<{
    name?: string;
    description?: string;
  }>({});

  const [avatarFile, setAvatarFile] = createSignal<File | null>(null);
  const [avatarPreview, setAvatarPreview] = createSignal<string | null>(null);
  const [avatarCleared, setAvatarCleared] = createSignal(false);
  const [avatarError, setAvatarError] = createSignal<string | null>(null);
  const [cropSource, setCropSource] = createSignal<string | null>(null);
  let previewUrl: string | null = null;
  let cropUrl: string | null = null;
  let fileInput: HTMLInputElement | undefined;
  let descriptionEl: HTMLTextAreaElement | undefined;

  const editingPersona = () =>
    personas().find((persona) => persona.id === editingId()) ?? null;

  const avatarSrc = () =>
    avatarPreview() ??
    (avatarCleared() ? null : (editingPersona()?.avatarUrl ?? null));

  const clearAvatarState = () => {
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      previewUrl = null;
    }
    if (cropUrl) {
      URL.revokeObjectURL(cropUrl);
      cropUrl = null;
    }
    setAvatarFile(null);
    setAvatarPreview(null);
    setAvatarCleared(false);
    setAvatarError(null);
    setCropSource(null);
    if (fileInput) fileInput.value = "";
  };

  onSettled(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    if (cropUrl) URL.revokeObjectURL(cropUrl);
  });

  const resetForm = () => {
    setEditingId(null);
    setName("");
    setDescription("");
    setIsDefault(false);
    setErrors({});
    setSaveError(null);
    clearAvatarState();
  };

  const closeCrop = () => {
    setCropSource(null);
    if (cropUrl) {
      URL.revokeObjectURL(cropUrl);
      cropUrl = null;
    }
  };

  const pickAvatar = (event: Event) => {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    setAvatarError(null);
    if (!isUploadableImage(file)) {
      setAvatarError("Choose an image file under 10 MB.");
      return;
    }
    if (cropUrl) URL.revokeObjectURL(cropUrl);
    cropUrl = URL.createObjectURL(file);
    setCropSource(cropUrl);
  };

  const acceptCrop = (blob: Blob) => {
    const file = new File([blob], "persona.webp", { type: "image/webp" });
    closeCrop();
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = URL.createObjectURL(file);
    setAvatarFile(file);
    setAvatarPreview(previewUrl);
    setAvatarCleared(false);
  };

  const removeAvatar = () => {
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      previewUrl = null;
    }
    setAvatarFile(null);
    setAvatarPreview(null);
    setAvatarCleared(true);
    setAvatarError(null);
  };

  const startCreate = () => {
    resetForm();
    setView("form");
  };

  const startEdit = (persona: Persona) => {
    resetForm();
    setEditingId(persona.id);
    setName(persona.name);
    setDescription(persona.description);
    setIsDefault(Boolean(persona.isDefault));
    setView("form");
  };

  const goBack = () => {
    if (view() === "form") {
      resetForm();
      setView("list");
    } else {
      props.onOpenChange(false);
    }
  };

  createEffect(
    () => props.open,
    (open) => {
      resetForm();
      setView("list");
      setLoadError(null);
      if (!open) return;
      const key = auth.user()?.email ?? "me";
      setLoading(true);
      void loadPersonas(key)
        .catch((error) =>
          setLoadError(
            error instanceof Error
              ? error.message
              : "Could not load your personas.",
          ),
        )
        .finally(() => setLoading(false));
    },
  );

  const appendSnippet = (snippet: string) => {
    const current = description();
    const next =
      current.trim().length > 0 ? `${current.trimEnd()}\n${snippet}` : snippet;
    setDescription(next.slice(0, DESCRIPTION_MAX));
    setErrors((value) => ({ ...value, description: undefined }));
    descriptionEl?.focus();
  };

  /** Hide snippet chips whose section already exists in the description. */
  const remainingSnippets = () => {
    const text = description().toLowerCase();
    return CHARACTER_SNIPPETS.filter(
      (snippet) => !text.includes(`## ${snippet.label.toLowerCase()}`),
    );
  };

  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    const parsed = personaFormSchema.safeParse({
      name: name(),
      description: description(),
    });
    if (!parsed.success) {
      const nextErrors: { name?: string; description?: string } = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (key === "name" && !nextErrors.name) {
          nextErrors.name = issue.message;
        }
        if (key === "description" && !nextErrors.description) {
          nextErrors.description = issue.message;
        }
      }
      setErrors(nextErrors);
      return;
    }

    setSaving(true);
    setSaveError(null);
    let uploadedKey: string | null = null;
    try {
      let avatarUrl = editingPersona()?.avatarUrl ?? null;
      let avatarKey: string | null | undefined;
      const file = avatarFile();
      if (file) {
        const [uploaded] = await uploadFiles("avatar", { files: [file] });
        if (!uploaded) throw new Error("Image upload returned no file.");
        uploadedKey = uploaded.key;
        avatarUrl = uploaded.ufsUrl;
        avatarKey = uploaded.key;
      } else if (avatarCleared()) {
        avatarUrl = null;
        avatarKey = null;
      }

      const values = {
        ...parsed.data,
        avatarUrl,
        ...(avatarKey !== undefined ? { avatarKey } : {}),
        isDefault: isDefault(),
      };
      const editing = editingId();
      const saved = editing
        ? await editPersona(editing, values)
        : await addPersona(values);
      props.onSaved?.(saved);
      resetForm();
      setView("list");
    } catch (error) {
      if (uploadedKey) void deleteUpload(uploadedKey);
      setSaveError(
        error instanceof Error ? error.message : "Could not save the persona.",
      );
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async (id: string) => {
    try {
      await removePersona(id);
      if (editingId() === id) {
        resetForm();
        setView("list");
      }
      props.onDeleted?.(id);
    } catch (error) {
      throw error instanceof Error
        ? error
        : new Error("Could not delete the persona.");
    }
  };

  const title = () =>
    view() === "form"
      ? editingId()
        ? "Edit Persona"
        : "New Persona"
      : "Personas";

  return (
    <>
      <Dialog open={props.open} onOpenChange={props.onOpenChange}>
        <DialogContent
          class="max-h-[90dvh] w-[calc(100%-2rem)] min-w-0 gap-0 overflow-x-hidden overflow-y-auto p-0 sm:max-w-sm"
          showCloseButton={false}
        >
          <DialogHeader class="sr-only">
            <DialogTitle>Personas</DialogTitle>
            <DialogDescription>
              Manage the identities you use when chatting with bots.
            </DialogDescription>
          </DialogHeader>

          <div class="sticky top-0 z-10 flex w-full min-w-0 items-center gap-2 bg-popover px-3 py-3">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={
                view() === "form" ? "Back to personas" : "Close personas"
              }
              onClick={goBack}
            >
              <ArrowLeftIcon class="size-5" />
            </Button>
            <p class="flex-1 text-center text-sm font-semibold tracking-wide uppercase">
              {title()}
            </p>
            <span class="size-8 shrink-0" aria-hidden="true" />
          </div>

          <Show when={view() === "list"}>
            <div class="w-full min-w-0 space-y-3 px-4 pb-5">
              <Show when={loadError()}>
                {(message) => (
                  <p class="text-destructive text-sm" role="alert">
                    {message()}
                  </p>
                )}
              </Show>

              <button
                type="button"
                class="hover:bg-muted flex w-full cursor-pointer items-center gap-3 rounded-lg px-2 py-2.5 text-left transition-colors"
                onClick={startCreate}
              >
                <span class="bg-primary text-primary-foreground grid size-10 shrink-0 place-items-center rounded-full">
                  <PlusIcon class="size-5" />
                </span>
                <span class="text-sm font-medium">Add Persona</span>
              </button>

              <Show
                when={!loading() || personas().length > 0}
                fallback={
                  <p class="text-muted-foreground px-2 text-sm">
                    Loading personas…
                  </p>
                }
              >
                <Show
                  when={personas().length > 0}
                  fallback={
                    <p class="text-muted-foreground px-2 py-8 text-center text-xs">
                      No personas yet. Tap Add Persona to create one.
                    </p>
                  }
                >
                  <div class="divide-border divide-y">
                    <For each={personas()}>
                      {(persona) => {
                        const selected = () => props.selectedId === persona.id;
                        const rowContent = (
                          <>
                            <Avatar class="size-10 shrink-0">
                              <Show when={persona.avatarUrl}>
                                {(src) => (
                                  <AvatarImage src={src() ?? ""} alt="" />
                                )}
                              </Show>
                              <AvatarFallback>
                                <UserIcon class="size-5" />
                              </AvatarFallback>
                            </Avatar>
                            <div class="min-w-0 flex-1">
                              <p class="truncate text-sm font-medium">
                                {persona.name}
                              </p>
                              <Show when={persona.isDefault}>
                                <p class="text-muted-foreground text-[11px]">
                                  Default persona
                                </p>
                              </Show>
                            </div>
                            <Show when={selected()}>
                              <CheckIcon class="text-primary size-4 shrink-0" />
                            </Show>
                          </>
                        );
                        return (
                          <div class="flex items-center gap-2 px-2 py-2">
                            <Show
                              when={props.onSelect}
                              fallback={
                                <div class="flex min-w-0 flex-1 items-center gap-3">
                                  {rowContent}
                                </div>
                              }
                            >
                              <button
                                type="button"
                                class="hover:bg-muted flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 text-left transition-colors"
                                onClick={() => {
                                  props.onSelect?.(persona);
                                  props.onOpenChange(false);
                                }}
                              >
                                {rowContent}
                              </button>
                            </Show>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              aria-label={`Edit ${persona.name}`}
                              onClick={() => startEdit(persona)}
                            >
                              <PencilIcon class="size-4" />
                            </Button>
                          </div>
                        );
                      }}
                    </For>
                  </div>
                </Show>
              </Show>
            </div>
          </Show>

          <Show when={view() === "form"}>
            <form onSubmit={submit} class="w-full min-w-0 space-y-4 px-4 pb-5">
              <div class="flex flex-col items-center gap-2 pt-1">
                <div class="relative">
                  <Avatar class="size-24">
                    <Show when={avatarSrc()}>
                      {(src) => <AvatarImage src={src() ?? ""} alt="" />}
                    </Show>
                    <AvatarFallback>
                      <UserIcon class="size-10" />
                    </AvatarFallback>
                  </Avatar>
                  <input
                    ref={fileInput}
                    type="file"
                    accept="image/*"
                    class="sr-only"
                    onChange={pickAvatar}
                  />
                  <button
                    type="button"
                    class="bg-primary text-primary-foreground ring-popover absolute right-0 bottom-0 grid size-8 cursor-pointer place-items-center rounded-full ring-2 transition-opacity hover:opacity-90"
                    aria-label="Upload persona avatar"
                    title="Upload persona avatar"
                    onClick={() => fileInput?.click()}
                  >
                    <CameraIcon class="size-4" />
                  </button>
                </div>
                <Show when={avatarSrc()}>
                  <button
                    type="button"
                    class="text-muted-foreground hover:text-foreground text-xs underline underline-offset-2"
                    onClick={removeAvatar}
                  >
                    Remove photo
                  </button>
                </Show>
                <Show when={avatarError()}>
                  {(message) => (
                    <p class="text-destructive text-xs" role="alert">
                      {message()}
                    </p>
                  )}
                </Show>
              </div>

              <div class="space-y-1.5">
                <label class="text-sm font-medium" for="personas-dialog-name">
                  My Name
                </label>
                <Input
                  id="personas-dialog-name"
                  value={name()}
                  placeholder="Enter a name"
                  aria-invalid={errors().name ? "true" : undefined}
                  onValueChange={(value) => {
                    setName(value);
                    setErrors((current) => ({ ...current, name: undefined }));
                  }}
                />
                <Show when={errors().name}>
                  {(message) => (
                    <p class="text-destructive text-xs" role="alert">
                      {message()}
                    </p>
                  )}
                </Show>
              </div>

              <div class="space-y-1.5">
                <label
                  class="text-sm font-medium"
                  for="personas-dialog-description"
                >
                  My Description
                </label>
                <Textarea
                  ref={descriptionEl}
                  id="personas-dialog-description"
                  rows={4}
                  maxlength={DESCRIPTION_MAX}
                  value={description()}
                  placeholder="Describe any background details you would like the bots to remember about you"
                  aria-invalid={errors().description ? "true" : undefined}
                  onInput={(event) => {
                    setDescription(event.currentTarget.value);
                    setErrors((current) => ({
                      ...current,
                      description: undefined,
                    }));
                  }}
                />
                <div class="flex items-center justify-between gap-2">
                  <Show when={errors().description}>
                    {(message) => (
                      <p class="text-destructive text-xs" role="alert">
                        {message()}
                      </p>
                    )}
                  </Show>
                  <p class="text-muted-foreground ml-auto text-[11px] tabular-nums">
                    {description().length}/{DESCRIPTION_MAX}
                  </p>
                </div>
              </div>

              <Show when={remainingSnippets().length > 0}>
                <SuggestionChips
                  ariaLabel="Description suggestions"
                  suggestions={remainingSnippets().map((snippet) => ({
                    label: snippet.label,
                    onSelect: () => appendSnippet(snippet.text),
                  }))}
                />
              </Show>

              <div class="flex items-center justify-between gap-4 py-1">
                <label
                  class="cursor-pointer text-sm font-medium"
                  for="personas-dialog-default"
                >
                  Set as Default
                </label>
                <Switch
                  id="personas-dialog-default"
                  aria-label="Set as default persona"
                  checked={isDefault()}
                  onCheckedChange={(checked) => setIsDefault(checked)}
                />
              </div>

              <Show when={saveError()}>
                {(message) => (
                  <p class="text-destructive text-sm" role="alert">
                    {message()}
                  </p>
                )}
              </Show>

              <Button
                type="submit"
                class="h-11 w-full rounded-xl text-sm font-semibold"
                disabled={saving() || !name().trim()}
              >
                {saving() ? "Saving…" : "Save"}
              </Button>

              <Show when={editingId()}>
                <Button
                  type="button"
                  variant="ghost"
                  class="text-destructive hover:text-destructive w-full"
                  onClick={() => {
                    const persona = editingPersona();
                    if (persona) setPendingDelete(persona);
                  }}
                >
                  <TrashIcon class="size-4" />
                  Delete persona
                </Button>
              </Show>
            </form>
          </Show>
        </DialogContent>
      </Dialog>

      <ImageCropDialog
        open={cropSource() !== null}
        src={cropSource()}
        title="Crop avatar"
        description="Drag the image to frame it, scroll or pinch to zoom."
        onCancel={closeCrop}
        onConfirm={acceptCrop}
      />

      <ConfirmDialog
        open={pendingDelete() !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null);
        }}
        title="Delete this persona?"
        description={
          pendingDelete()
            ? `“${pendingDelete()!.name}” will be permanently removed from your saved personas.`
            : "This persona will be permanently removed."
        }
        confirmLabel="Delete persona"
        onConfirm={async () => {
          const persona = pendingDelete();
          if (!persona) return;
          await confirmDelete(persona.id);
          setPendingDelete(null);
        }}
      />
    </>
  );
}
