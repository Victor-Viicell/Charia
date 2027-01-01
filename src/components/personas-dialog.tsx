import { For, Show, createEffect, createSignal } from "solid-js";

import { AvatarField } from "~/components/avatar-field";
import { BehaviorSettingsFields } from "~/components/behavior-settings";
import { ConfirmDialog } from "~/components/confirm-dialog";
import { LabeledField } from "~/components/form-field";
import {
  LorebookLinkField,
  type LinkedLorebook,
} from "~/components/lorebook-link-field";
import { SuggestionChips } from "~/components/suggestion-chips";
import { TokenHint } from "~/components/token-count";
import { UpgradeDialog } from "~/components/upgrade-dialog";
import {
  ArrowLeftIcon,
  CheckIcon,
  PencilIcon,
  PlusIcon,
  SlidersIcon,
  TrashIcon,
  UserIcon,
} from "~/components/icons";
import { Avatar, AvatarFallback, AvatarImage } from "~/components/ui/avatar";
import { Button } from "~/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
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
import {
  DEFAULT_PERSONA_BEHAVIOR,
  PERSONA_BEHAVIOR_GROUPS,
  normalizeBehavior,
  type BehaviorSettings,
} from "~/lib/behavior";
import { DESCRIPTION_SUGGESTIONS } from "~/lib/character-templates";
import { deleteUpload } from "~/lib/content";
import {
  addPersona,
  editPersona,
  loadPersonaDefaults,
  loadPersonas,
  personaDefaults,
  personas,
  removePersona,
  savePersonaDefaults,
} from "~/lib/personas";
import { getInkTierConfig } from "~/lib/ink";
import { personaFormSchema, type Persona } from "~/lib/schemas";
import { uploadFiles } from "~/lib/uploadthing";
import { upgradePromptFor, type UpgradePrompt } from "~/lib/upgrade";

/** The character sections from the bot description suggestions. */
const CHARACTER_SNIPPETS = DESCRIPTION_SUGGESTIONS.filter(
  (suggestion) => suggestion.group === "character",
);

export interface PersonasDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** When given, choosing a persona row applies it. Null means no persona. */
  onSelect?: (persona: Persona | null) => void;
  /** Offer a "No persona" choice at the top of the list. */
  allowNone?: boolean;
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

  const [view, setView] = createSignal<"list" | "form" | "defaults">(
    "list",
  );
  const [loading, setLoading] = createSignal(false);
  const [loadError, setLoadError] = createSignal<string | null>(null);
  const [saving, setSaving] = createSignal(false);
  const [saveError, setSaveError] = createSignal<string | null>(null);
  const [upgradePrompt, setUpgradePrompt] = createSignal<UpgradePrompt | null>(
    null,
  );
  const [pendingDelete, setPendingDelete] = createSignal<Persona | null>(null);

  const [editingId, setEditingId] = createSignal<string | null>(null);
  const [name, setName] = createSignal("");
  const [inChatName, setInChatName] = createSignal("");
  const [description, setDescription] = createSignal("");
  const [behavior, setBehavior] = createSignal<BehaviorSettings>({
    ...DEFAULT_PERSONA_BEHAVIOR,
  });
  const [customInstruction, setCustomInstruction] = createSignal("");
  const [isDefault, setIsDefault] = createSignal(false);
  const [linkedLorebooks, setLinkedLorebooks] = createSignal<LinkedLorebook[]>(
    [],
  );
  const [errors, setErrors] = createSignal<{
    name?: string;
    inChatName?: string;
    description?: string;
    lorebookIds?: string;
  }>({});

  const [avatarFile, setAvatarFile] = createSignal<File | null>(null);
  const [avatarCleared, setAvatarCleared] = createSignal(false);
  const [avatarError, setAvatarError] = createSignal<string | null>(null);
  let descriptionEl: HTMLTextAreaElement | undefined;

  const editingPersona = () =>
    personas().find((persona) => persona.id === editingId()) ?? null;
  /** Personas without their own upload inherit the account avatar. */
  const accountAvatarUrl = () => auth.user()?.avatarUrl ?? null;
  const personaLimit = () => getInkTierConfig(auth.user()?.plan).maxPersonas;

  const resetAvatar = () => {
    setAvatarFile(null);
    setAvatarCleared(false);
    setAvatarError(null);
  };

  const resetForm = () => {
    setEditingId(null);
    setName("");
    setInChatName("");
    setDescription("");
    setBehavior({ ...DEFAULT_PERSONA_BEHAVIOR });
    setCustomInstruction("");
    setIsDefault(false);
    setLinkedLorebooks([]);
    setErrors({});
    setSaveError(null);
    setUpgradePrompt(null);
    resetAvatar();
  };

  const startCreate = () => {
    resetForm();
    // New personas inherit the account's no-persona behavior until edited.
    const defaults = personaDefaults();
    setBehavior(normalizeBehavior(defaults.behavior, DEFAULT_PERSONA_BEHAVIOR));
    setCustomInstruction(defaults.customInstruction);
    setView("form");
  };

  const startDefaults = () => {
    resetForm();
    const defaults = personaDefaults();
    setBehavior(normalizeBehavior(defaults.behavior, DEFAULT_PERSONA_BEHAVIOR));
    setCustomInstruction(defaults.customInstruction);
    setView("defaults");
  };

  const startEdit = (persona: Persona) => {
    resetForm();
    setEditingId(persona.id);
    setName(persona.name);
    setInChatName(persona.inChatName ?? "");
    setDescription(persona.description);
    setBehavior(normalizeBehavior(persona.behavior, DEFAULT_PERSONA_BEHAVIOR));
    setCustomInstruction(persona.customInstruction ?? "");
    setIsDefault(Boolean(persona.isDefault));
    setLinkedLorebooks(
      (persona.lorebooks ?? []).map((book) => ({
        id: book.id,
        slug: book.slug,
        name: book.name,
        avatarUrl: book.avatarUrl ?? null,
        entryCount: book.entryCount,
        nsfw: book.nsfw,
      })),
    );
    setView("form");
  };

  const goBack = () => {
    if (view() !== "list") {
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
      void loadPersonaDefaults(userKey).catch(() => undefined);
      void loadPersonas(userKey)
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
    setDescription(next);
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
      inChatName: inChatName(),
      description: description(),
      lorebookIds: linkedLorebooks().map((book) => book.id),
    });
    if (!parsed.success) {
      const nextErrors: {
        name?: string;
        inChatName?: string;
        description?: string;
        lorebookIds?: string;
      } = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (key === "name" && !nextErrors.name) {
          nextErrors.name = issue.message;
        }
        if (key === "inChatName" && !nextErrors.inChatName) {
          nextErrors.inChatName = issue.message;
        }
        if (key === "description" && !nextErrors.description) {
          nextErrors.description = issue.message;
        }
        if (key === "lorebookIds" && !nextErrors.lorebookIds) {
          nextErrors.lorebookIds = issue.message;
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
        behavior: behavior(),
        customInstruction: customInstruction().trim(),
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
      const prompt = upgradePromptFor(error);
      if (prompt) {
        setUpgradePrompt(prompt);
        setSaveError(null);
      } else {
        setSaveError(
          error instanceof Error
            ? error.message
            : "Could not save the persona.",
        );
      }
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

  const submitDefaults = async (event: SubmitEvent) => {
    event.preventDefault();
    if (saving()) return;
    setSaving(true);
    setSaveError(null);
    try {
      await savePersonaDefaults({
        behavior: behavior(),
        customInstruction: customInstruction().trim(),
      });
      resetForm();
      setView("list");
    } catch (error) {
      setSaveError(
        error instanceof Error
          ? error.message
          : "Could not save the no persona settings.",
      );
    } finally {
      setSaving(false);
    }
  };

  const title = () =>
    view() === "defaults"
      ? "No persona"
      : view() === "form"
        ? editingId()
          ? "Edit Persona"
          : "New Persona"
        : "Personas";

  return (
    <>
      <Dialog open={props.open} onOpenChange={props.onOpenChange}>
        <DialogContent
          class="max-h-[90dvh] w-[calc(100%-2rem)] min-w-0 gap-0 overflow-hidden p-0 sm:max-w-md"
          showCloseButton={false}
        >
          <DialogHeader class="sr-only">
            <DialogTitle>Personas</DialogTitle>
            <DialogDescription>
              Manage the identities you use when chatting with bots.
            </DialogDescription>
          </DialogHeader>

          <div class="flex w-full min-w-0 shrink-0 items-center gap-2 bg-popover px-3 py-3">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={
                view() !== "list" ? "Back to personas" : "Close personas"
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
                <span class="text-sm font-medium">Add Persona</span>
                <span class="text-muted-foreground ml-auto text-xs tabular-nums">
                  {personas().length}/{personaLimit() ?? "∞"}
                </span>
              </button>

              <div class="flex items-center gap-2 px-2 py-2">
                <Show
                  when={props.onSelect && props.allowNone}
                  fallback={
                    <div class="flex min-w-0 flex-1 items-center gap-3">
                      <Avatar class="size-10 shrink-0">
                        <Show when={accountAvatarUrl()}>
                          {(src) => <AvatarImage src={src() ?? ""} alt="" />}
                        </Show>
                        <AvatarFallback>
                          <UserIcon class="size-5" />
                        </AvatarFallback>
                      </Avatar>
                      <span class="min-w-0 flex-1">
                        <span class="block text-sm font-medium">No persona</span>
                        <span class="text-muted-foreground block text-[11px]">
                          Use your account name · New personas copy these
                          settings
                        </span>
                      </span>
                    </div>
                  }
                >
                  <button
                    type="button"
                    class="hover:bg-muted flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 text-left transition-colors"
                    onClick={() => {
                      props.onSelect?.(null);
                      props.onOpenChange(false);
                    }}
                  >
                    <Avatar class="size-10 shrink-0">
                      <Show when={accountAvatarUrl()}>
                        {(src) => <AvatarImage src={src() ?? ""} alt="" />}
                      </Show>
                      <AvatarFallback>
                        <UserIcon class="size-5" />
                      </AvatarFallback>
                    </Avatar>
                    <span class="min-w-0 flex-1">
                      <span class="block text-sm font-medium">No persona</span>
                      <span class="text-muted-foreground block text-[11px]">
                        Use your account name · New personas copy these
                        settings
                      </span>
                    </span>
                    <Show
                      when={
                        props.selectedId === null ||
                        props.selectedId === undefined
                      }
                    >
                      <CheckIcon class="text-primary size-4 shrink-0" />
                    </Show>
                  </button>
                </Show>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Edit no persona behavior"
                  onClick={startDefaults}
                >
                  <PencilIcon class="size-4" />
                </Button>
              </div>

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
                              <Show when={persona.avatarUrl || accountAvatarUrl()}>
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
                              <Show
                                when={
                                  persona.isDefault ||
                                  (persona.lorebooks?.length ?? 0) > 0 ||
                                  Boolean(
                                    persona.inChatName &&
                                      persona.inChatName !== persona.name,
                                  )
                                }
                              >
                                <p class="text-muted-foreground text-[11px]">
                                  {[
                                    persona.inChatName &&
                                    persona.inChatName !== persona.name
                                      ? `In chat: ${persona.inChatName}`
                                      : null,
                                    persona.isDefault ? "Default persona" : null,
                                    (persona.lorebooks?.length ?? 0) > 0
                                      ? `${persona.lorebooks?.length} ${
                                          persona.lorebooks?.length === 1
                                            ? "lorebook"
                                            : "lorebooks"
                                        }`
                                      : null,
                                  ]
                                    .filter(Boolean)
                                    .join(" · ")}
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

          <Show when={view() === "defaults"}>
            <form
              onSubmit={submitDefaults}
              class="w-full min-w-0 min-h-0 flex-1 space-y-4 overflow-y-auto px-4 pb-5"
            >
              <Card>
                <CardHeader>
                  <CardTitle class="flex items-center gap-2 text-base">
                    <span class="bg-primary/10 text-primary grid size-8 place-items-center rounded-lg">
                      <SlidersIcon class="size-4" />
                    </span>
                    No persona behavior
                  </CardTitle>
                  <CardDescription>
                    Used when no persona is selected, and copied into new
                    personas until you edit them. Shapes how the impersonation
                    feature writes your messages.
                  </CardDescription>
                </CardHeader>
                <CardContent class="space-y-4">
                  <BehaviorSettingsFields
                    value={behavior()}
                    groups={PERSONA_BEHAVIOR_GROUPS}
                    onChange={(id, value) =>
                      setBehavior((current) => ({ ...current, [id]: value }))
                    }
                  />

                  <LabeledField
                    id="persona-defaults-custom-instruction"
                    label="Custom instruction"
                    hint="Extra directives appended when generating messages without a persona."
                  >
                    <Textarea
                      id="persona-defaults-custom-instruction"
                      rows={3}
                      value={customInstruction()}
                      placeholder="For example: Write my messages in the first person as “I”, with short, dry humor…"
                      onInput={(event) =>
                        setCustomInstruction(event.currentTarget.value)
                      }
                    />
                  </LabeledField>
                </CardContent>
              </Card>

              <Show when={saveError()}>
                {(message) => (
                  <p class="text-destructive text-sm" role="alert">
                    {message()}
                  </p>
                )}
              </Show>

              <div class="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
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
                  disabled={saving()}
                >
                  <CheckIcon class="size-4" />
                  {saving() ? "Saving…" : "Save"}
                </Button>
              </div>
            </form>
          </Show>

          <Show when={view() === "form"}>
            <form onSubmit={submit} class="w-full min-w-0 min-h-0 flex-1 space-y-4 overflow-y-auto px-4 pb-5">
              <Card>
                <CardHeader>
                  <CardTitle class="flex items-center gap-2 text-base">
                    <span class="bg-primary/10 text-primary grid size-8 place-items-center rounded-lg">
                      <UserIcon class="size-4" />
                    </span>
                    Info
                  </CardTitle>
                  <CardDescription>
                    Shown on your messages and in persona lists.
                  </CardDescription>
                </CardHeader>
                <CardContent class="space-y-5">
                  <AvatarField
                    file={avatarFile()}
                    onFileChange={(file) => {
                      setAvatarError(null);
                      setAvatarFile(file);
                      if (file) setAvatarCleared(false);
                    }}
                    currentUrl={
                      avatarCleared()
                        ? null
                        : (editingPersona()?.avatarUrl ?? accountAvatarUrl())
                    }
                    onRemove={() => setAvatarCleared(true)}
                    removable={
                      avatarFile() !== null ||
                      Boolean(editingPersona()?.avatarUrl)
                    }
                    disabled={saving()}
                    error={avatarError()}
                    onError={setAvatarError}
                    icon={UserIcon}
                    hint="Uses your profile avatar by default unless you upload a custom one. PNG, JPG, or WebP up to 10 MB. Cropped to a 512×512 square."
                    uploadLabel="Upload avatar"
                    changeLabel="Change avatar"
                  />

                  <LabeledField
                    id="personas-dialog-name"
                    label="My Name"
                    error={errors().name}
                  >
                    <Input
                      id="personas-dialog-name"
                      value={name()}
                      placeholder="Enter a name"
                      aria-invalid={errors().name ? "true" : undefined}
                      onValueChange={(value) => {
                        setName(value);
                        setErrors((current) => ({
                          ...current,
                          name: undefined,
                        }));
                      }}
                    />
                  </LabeledField>

                  <LabeledField
                    id="personas-dialog-in-chat-name"
                    label="In-session name"
                    hint="What bots and the chat call you. Leave empty to use this persona's name."
                    error={errors().inChatName}
                  >
                    <Input
                      id="personas-dialog-in-chat-name"
                      value={inChatName()}
                      placeholder={name().trim() || "Name used in chat"}
                      aria-invalid={errors().inChatName ? "true" : undefined}
                      onValueChange={(value) => {
                        setInChatName(value);
                        setErrors((current) => ({
                          ...current,
                          inChatName: undefined,
                        }));
                      }}
                    />
                  </LabeledField>

                  <div class="flex items-center justify-between gap-4 rounded-lg border p-3">
                    <div class="space-y-0.5">
                      <p class="text-sm font-medium">Set as Default</p>
                      <p class="text-muted-foreground text-xs">
                        Use this persona automatically in new chats.
                      </p>
                    </div>
                    <Switch
                      aria-label="Set as default persona"
                      checked={isDefault()}
                      onCheckedChange={(checked) => setIsDefault(checked)}
                    />
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle class="flex items-center gap-2 text-base">
                    <span class="bg-primary/10 text-primary grid size-8 place-items-center rounded-lg">
                      <SlidersIcon class="size-4" />
                    </span>
                    Definition
                  </CardTitle>
                  <CardDescription>
                    Tell bots who you are and what they should remember about
                    you.
                  </CardDescription>
                </CardHeader>
                <CardContent class="space-y-4">
                  <LabeledField
                    id="personas-dialog-description"
                    label="My Description"
                    hint="Pick a suggestion below to start, then keep only the lines you need."
                    error={errors().description}
                    action={<TokenHint text={description()} />}
                  >
                    <Textarea
                      ref={descriptionEl}
                      id="personas-dialog-description"
                      rows={8}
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
                    <Show when={remainingSnippets().length > 0}>
                      <SuggestionChips
                        class="mt-2"
                        ariaLabel="Description suggestions"
                        suggestions={remainingSnippets().map((snippet) => ({
                          label: snippet.label,
                          onSelect: () => appendSnippet(snippet.text),
                        }))}
                      />
                    </Show>
                  </LabeledField>

                  <LorebookLinkField
                    value={linkedLorebooks()}
                    onChange={(value) => {
                      setLinkedLorebooks(value);
                      setErrors((current) => ({
                        ...current,
                        lorebookIds: undefined,
                      }));
                    }}
                    error={errors().lorebookIds}
                    description="Linked lorebooks add their World Info to every session that uses this persona, alongside the session's own lorebooks."
                    removeTarget="persona"
                  />
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle class="flex items-center gap-2 text-base">
                    <span class="bg-primary/10 text-primary grid size-8 place-items-center rounded-lg">
                      <SlidersIcon class="size-4" />
                    </span>
                    Behavior
                  </CardTitle>
                  <CardDescription>
                    Shape how the impersonation feature writes your messages
                    as this persona — for example, pick First person under
                    Point of view to write as “I” instead of “you”. Every
                    slider starts at None (no instruction).
                  </CardDescription>
                </CardHeader>
                <CardContent class="space-y-4">
                  <BehaviorSettingsFields
                    value={behavior()}
                    groups={PERSONA_BEHAVIOR_GROUPS}
                    onChange={(id, value) =>
                      setBehavior((current) => ({ ...current, [id]: value }))
                    }
                  />

                  <LabeledField
                    id="personas-dialog-custom-instruction"
                    label="Custom instruction"
                    hint="Extra directives appended when generating messages as your persona."
                  >
                    <Textarea
                      id="personas-dialog-custom-instruction"
                      rows={3}
                      value={customInstruction()}
                      placeholder="For example: Write my messages in the first person as “I”, with short, dry humor…"
                      onInput={(event) =>
                        setCustomInstruction(event.currentTarget.value)
                      }
                    />
                  </LabeledField>
                </CardContent>
              </Card>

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
                      const persona = editingPersona();
                      if (persona) setPendingDelete(persona);
                    }}
                  >
                    <TrashIcon class="size-4" />
                    Delete persona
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

      <UpgradeDialog
        open={upgradePrompt() !== null}
        onOpenChange={(open) => {
          if (!open) setUpgradePrompt(null);
        }}
        title={upgradePrompt()?.title ?? ""}
        description={upgradePrompt()?.description ?? ""}
      />
    </>
  );
}
