import { For, Show, createEffect, createSignal } from "solid-js";

import { ConfirmDialog } from "~/components/confirm-dialog";
import { LabeledField } from "~/components/form-field";
import {
  ArrowLeftIcon,
  CheckIcon,
  LanguagesIcon,
  PencilIcon,
  PlusIcon,
  TrashIcon,
} from "~/components/icons";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { Textarea } from "~/components/ui/textarea";
import { useAuth } from "~/lib/auth";
import { translatorFormSchema, type Translator } from "~/lib/schemas";
import {
  addTranslator,
  editTranslator,
  loadTranslators,
  removeTranslator,
  translators,
} from "~/lib/translators";

export interface TranslatorsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** When given, choosing a translator row applies it. Null clears it. */
  onSelect?: (translator: Translator | null) => void;
  /** Offer a "No translator" choice at the top of the list. */
  allowNone?: boolean;
  /** Currently selected translator id, to highlight its row. */
  selectedId?: string | null;
  /** Called after a translator is deleted, e.g. to clear a stale selection. */
  onDeleted?: (id: string) => void;
  /** Called after a translator is created or edited. */
  onSaved?: (translator: Translator) => void;
}

/**
 * Compact manager for the reader's rewrite styles ("Pirate speech", "Emojicat",
 * "Japanese", …). Mirrors the personas sheet: list, pick, add, edit, delete.
 */
export function TranslatorsDialog(props: TranslatorsDialogProps) {
  const auth = useAuth();

  const [view, setView] = createSignal<"list" | "form">("list");
  const [loading, setLoading] = createSignal(false);
  const [loadError, setLoadError] = createSignal<string | null>(null);
  const [saving, setSaving] = createSignal(false);
  const [saveError, setSaveError] = createSignal<string | null>(null);
  const [pendingDelete, setPendingDelete] = createSignal<Translator | null>(null);

  const [editingId, setEditingId] = createSignal<string | null>(null);
  const [name, setName] = createSignal("");
  const [instructions, setInstructions] = createSignal("");
  const [errors, setErrors] = createSignal<{
    name?: string;
    instructions?: string;
  }>({});

  const editingTranslator = () =>
    translators().find((translator) => translator.id === editingId()) ?? null;

  const resetForm = () => {
    setEditingId(null);
    setName("");
    setInstructions("");
    setErrors({});
    setSaveError(null);
  };

  const startCreate = () => {
    resetForm();
    setView("form");
  };

  const startEdit = (translator: Translator) => {
    resetForm();
    setEditingId(translator.id);
    setName(translator.name);
    setInstructions(translator.instructions);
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
    () => ({ open: props.open, userKey: auth.user()?.email ?? "me" }),
    ({ open, userKey }) => {
      resetForm();
      setView("list");
      setLoadError(null);
      if (!open) return;
      setLoading(true);
      void loadTranslators(userKey)
        .catch((error) =>
          setLoadError(
            error instanceof Error
              ? error.message
              : "Could not load your translators.",
          ),
        )
        .finally(() => setLoading(false));
    },
  );

  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    const parsed = translatorFormSchema.safeParse({
      name: name(),
      instructions: instructions(),
    });
    if (!parsed.success) {
      const nextErrors: { name?: string; instructions?: string } = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (key === "name" && !nextErrors.name) {
          nextErrors.name = issue.message;
        }
        if (key === "instructions" && !nextErrors.instructions) {
          nextErrors.instructions = issue.message;
        }
      }
      setErrors(nextErrors);
      return;
    }

    setSaving(true);
    setSaveError(null);
    try {
      const editing = editingId();
      const saved = editing
        ? await editTranslator(editing, parsed.data)
        : await addTranslator(parsed.data);
      props.onSaved?.(saved);
      resetForm();
      setView("list");
    } catch (error) {
      setSaveError(
        error instanceof Error ? error.message : "Could not save the translator.",
      );
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async (id: string) => {
    try {
      await removeTranslator(id);
      if (editingId() === id) {
        resetForm();
        setView("list");
      }
      props.onDeleted?.(id);
    } catch (error) {
      throw error instanceof Error
        ? error
        : new Error("Could not delete the translator.");
    }
  };

  const title = () =>
    view() === "form"
      ? editingId()
        ? "Edit Translator"
        : "New Translator"
      : "Translators";

  return (
    <>
      <Dialog open={props.open} onOpenChange={props.onOpenChange}>
        <DialogContent
          class="max-h-[90dvh] w-[calc(100%-2rem)] min-w-0 gap-0 overflow-hidden p-0 sm:max-w-md"
          showCloseButton={false}
        >
          <DialogHeader class="sr-only">
            <DialogTitle>Translators</DialogTitle>
            <DialogDescription>
              Create rewrite styles for the translate button in the message box.
            </DialogDescription>
          </DialogHeader>

          <div class="flex w-full min-w-0 shrink-0 items-center gap-2 bg-popover px-3 py-3">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={
                view() === "form" ? "Back to translators" : "Close translators"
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
            <div class="w-full min-w-0 min-h-0 flex-1 space-y-3 overflow-y-auto px-4 pb-5">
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
                <span class="text-sm font-medium">Add Translator</span>
              </button>

              <Show when={props.onSelect && props.allowNone}>
                <button
                  type="button"
                  class="hover:bg-muted flex w-full cursor-pointer items-center gap-3 rounded-lg px-2 py-2.5 text-left transition-colors"
                  onClick={() => {
                    props.onSelect?.(null);
                    props.onOpenChange(false);
                  }}
                >
                  <span class="bg-muted text-muted-foreground grid size-10 shrink-0 place-items-center rounded-full">
                    <LanguagesIcon class="size-5" />
                  </span>
                  <span class="min-w-0 flex-1">
                    <span class="block text-sm font-medium">No translator</span>
                    <span class="text-muted-foreground block text-[11px]">
                      Pick one from the list to use the translate button
                    </span>
                  </span>
                  <Show
                    when={
                      props.selectedId === null || props.selectedId === undefined
                    }
                  >
                    <CheckIcon class="text-primary size-4 shrink-0" />
                  </Show>
                </button>
              </Show>

              <Show
                when={!loading() || translators().length > 0}
                fallback={
                  <p class="text-muted-foreground px-2 text-sm">
                    Loading translators…
                  </p>
                }
              >
                <Show
                  when={translators().length > 0}
                  fallback={
                    <p class="text-muted-foreground px-2 py-8 text-center text-xs">
                      No translators yet. Tap Add Translator to create one, like
                      Pirate speech, Emojicat, or Japanese.
                    </p>
                  }
                >
                  <div class="divide-border divide-y">
                    <For each={translators()}>
                      {(translator) => {
                        const selected = () =>
                          props.selectedId === translator.id;
                        const rowContent = (
                          <>
                            <span class="bg-muted text-muted-foreground grid size-10 shrink-0 place-items-center rounded-full">
                              <LanguagesIcon class="size-5" />
                            </span>
                            <span class="min-w-0 flex-1">
                              <span class="block truncate text-sm font-medium">
                                {translator.name}
                              </span>
                              <Show when={translator.instructions.trim()}>
                                <span class="text-muted-foreground line-clamp-1 block text-[11px]">
                                  {translator.instructions.trim()}
                                </span>
                              </Show>
                            </span>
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
                                  props.onSelect?.(translator);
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
                              aria-label={`Edit ${translator.name}`}
                              onClick={() => startEdit(translator)}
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
            <form
              onSubmit={submit}
              class="w-full min-w-0 min-h-0 flex-1 space-y-4 overflow-y-auto px-4 pb-5"
            >
              <div class="space-y-1">
                <p class="text-muted-foreground text-xs">
                  Name the style and describe the feel in a few words.
                </p>
              </div>

              <LabeledField
                id="translator-name"
                label="Name"
                error={errors().name}
              >
                <Input
                  id="translator-name"
                  value={name()}
                  placeholder="e.g. Emojicat, British gentleman, Pirate speech"
                  aria-invalid={errors().name ? "true" : undefined}
                  onValueChange={(value) => {
                    setName(value);
                    setErrors((current) => ({ ...current, name: undefined }));
                  }}
                />
              </LabeledField>

              <LabeledField
                id="translator-instructions"
                label="Feel"
                hint="Just the vibe — vocabulary, accent, tone, gimmicks. The AI fills in the rest."
                error={errors().instructions}
              >
                <Textarea
                  id="translator-instructions"
                  rows={2}
                  value={instructions()}
                  placeholder="e.g. Emoji cat writing"
                  aria-invalid={errors().instructions ? "true" : undefined}
                  onInput={(event) => {
                    setInstructions(event.currentTarget.value);
                    setErrors((current) => ({
                      ...current,
                      instructions: undefined,
                    }));
                  }}
                />
              </LabeledField>

              <Show when={saveError()}>
                {(message) => (
                  <p class="text-destructive text-sm" role="alert">
                    {message()}
                  </p>
                )}
              </Show>

              <div class="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <Show when={editingId()}>
                  <Button
                    type="button"
                    variant="ghost"
                    class="text-destructive hover:text-destructive w-full sm:mr-auto sm:w-auto"
                    onClick={() => {
                      const translator = editingTranslator();
                      if (translator) setPendingDelete(translator);
                    }}
                  >
                    <TrashIcon class="size-4" />
                    Delete translator
                  </Button>
                </Show>
                <Button
                  type="button"
                  variant="ghost"
                  class="w-full sm:w-auto"
                  onClick={goBack}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  class="w-full sm:w-auto"
                  disabled={saving() || !name().trim()}
                >
                  <CheckIcon class="size-4" />
                  {saving() ? "Saving…" : "Save"}
                </Button>
              </div>
            </form>
          </Show>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={pendingDelete() !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null);
        }}
        title="Delete this translator?"
        description={
          pendingDelete()
            ? `“${pendingDelete()!.name}” will be permanently removed.`
            : "This translator will be permanently removed."
        }
        confirmLabel="Delete translator"
        onConfirm={async () => {
          const translator = pendingDelete();
          if (!translator) return;
          await confirmDelete(translator.id);
          setPendingDelete(null);
        }}
      />
    </>
  );
}
