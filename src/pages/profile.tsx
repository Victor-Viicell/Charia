import { useNavigate } from "@solidjs/router";
import { For, Show, createEffect, createSignal, onCleanup } from "solid-js";

import { AvatarField } from "~/components/avatar-field";
import { LabeledField } from "~/components/form-field";
import {
  ChevronDownIcon,
  CrownIcon,
  PencilIcon,
  TrashIcon,
  UserIcon,
  UsersIcon,
  XIcon,
} from "~/components/icons";
import { getInitials } from "~/components/layout/app-shell";
import { PageHeader } from "~/components/page-header";
import { TagField } from "~/components/tag-field";
import { ThemePicker } from "~/components/theme-picker";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "~/components/ui/alert-dialog";
import { Badge } from "~/components/ui/badge";
import { Button, buttonVariants } from "~/components/ui/button";
import { Card, CardContent } from "~/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "~/components/ui/dialog";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "~/components/ui/collapsible";
import { Input } from "~/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Textarea } from "~/components/ui/textarea";
import { useAuth } from "~/lib/auth";
import { authClient } from "~/lib/auth-client";
import { LANGUAGES } from "~/lib/catalog";
import { SORT_OPTIONS, type SortId } from "~/lib/catalog-filters";
import { deleteUpload } from "~/lib/content";
import { createFormErrors } from "~/lib/forms";
import {
  profilePreferences,
  setProfilePreferences,
  type Persona,
} from "~/lib/profile-preferences";
import { fieldErrors, profileFormSchema, usernameSchema } from "~/lib/schemas";
import { uploadFiles } from "~/lib/uploadthing";
import { cn } from "~/lib/utils";

const ANY_LANGUAGE = "any";

const SORT_ITEMS = SORT_OPTIONS.map((option) => ({
  value: option.id as string,
  label: option.label,
}));

const LANGUAGE_ITEMS = [
  { value: ANY_LANGUAGE, label: "Any language" },
  ...LANGUAGES.map((language) => ({ value: language, label: language })),
];

interface SegmentedOption {
  value: string;
  label: string;
}

interface SegmentedSettingProps {
  label: string;
  hint?: string;
  value: string;
  options: readonly SegmentedOption[];
  onChange: (value: string) => void;
}

/** A labelled two-option segmented control, matching the creation form. */
function SegmentedSetting(props: SegmentedSettingProps) {
  return (
    <div class="space-y-2">
      <p class="text-sm font-medium">{props.label}</p>
      <div
        role="radiogroup"
        aria-label={props.label}
        class="bg-muted flex gap-1 rounded-lg p-1"
      >
        <For each={props.options}>
          {(option) => {
            const active = () => props.value === option.value;
            return (
              <button
                type="button"
                role="radio"
                aria-checked={active() ? "true" : "false"}
                onClick={() => props.onChange(option.value)}
                class={cn(
                  "flex min-w-0 flex-1 items-center justify-center rounded-md px-2 py-1.5 text-center text-sm leading-tight font-medium break-words transition-colors sm:px-3",
                  active()
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {option.label}
              </button>
            );
          }}
        </For>
      </div>
      <Show when={props.hint}>
        <p class="text-muted-foreground text-xs">{props.hint}</p>
      </Show>
    </div>
  );
}

export function ProfilePage() {
  const auth = useAuth();
  const navigate = useNavigate();
  const stored = profilePreferences();

  const [displayName, setDisplayName] = createSignal("");
  // Seed (and re-sync) from the auth store inside a tracking scope.
  createEffect(
    () => auth.user()?.displayName,
    (name) => {
      if (name) setDisplayName(name);
    },
  );

  const [username, setUsername] = createSignal("");
  const [usernameStatus, setUsernameStatus] = createSignal<
    "idle" | "checking" | "available" | "taken" | "error"
  >("idle");
  let usernameCheckSeq = 0;
  createEffect(
    () => auth.user()?.username,
    (name) => {
      if (!name) return;
      usernameCheckSeq += 1;
      setUsername(name);
      setUsernameStatus("idle");
    },
  );

  const [bio, setBio] = createSignal(stored.bio);
  const [followedTags, setFollowedTags] = createSignal<string[]>(
    stored.followedTags,
  );
  const [blockedTags, setBlockedTags] = createSignal<string[]>(
    stored.blockedTags,
  );
  const [defaultSort, setDefaultSort] = createSignal<SortId>(
    stored.defaultSort,
  );
  const [preferredLanguage, setPreferredLanguage] = createSignal(
    stored.preferredLanguage,
  );
  const [showNsfw, setShowNsfw] = createSignal(stored.showNsfw);
  const [showNsfl, setShowNsfl] = createSignal(stored.showNsfl);
  const [blurNsfw, setBlurNsfw] = createSignal(stored.blurNsfw);
  const [advancedOpen, setAdvancedOpen] = createSignal(false);

  const [personasOpen, setPersonasOpen] = createSignal(false);
  const [personas, setPersonas] = createSignal<Persona[]>(stored.personas);
  const [editingPersonaId, setEditingPersonaId] = createSignal<string | null>(
    null,
  );
  const [personaName, setPersonaName] = createSignal("");
  const [personaDescription, setPersonaDescription] = createSignal("");
  const [personaErrors, setPersonaErrors] = createSignal<{
    name?: string;
    description?: string;
  }>({});

  const [avatarFile, setAvatarFile] = createSignal<File | null>(null);
  const [avatarCleared, setAvatarCleared] = createSignal(false);
  const [avatarError, setAvatarError] = createSignal<string | null>(null);

  const [saved, setSaved] = createSignal(false);
  const [saving, setSaving] = createSignal(false);
  const [saveError, setSaveError] = createSignal<string | null>(null);
  const { errors, setErrors, clear } = createFormErrors();

  const [deleteOpen, setDeleteOpen] = createSignal(false);
  const [deleting, setDeleting] = createSignal(false);
  const [deleteError, setDeleteError] = createSignal<string | null>(null);

  let savedTimer: ReturnType<typeof setTimeout> | undefined;
  onCleanup(() => {
    if (savedTimer) clearTimeout(savedTimer);
  });

  const avatarUrl = () =>
    avatarCleared() ? null : (auth.user()?.avatarUrl ?? null);

  const resetPersonaForm = () => {
    setEditingPersonaId(null);
    setPersonaName("");
    setPersonaDescription("");
    setPersonaErrors({});
  };

  const closePersonas = () => {
    setPersonasOpen(false);
    resetPersonaForm();
  };

  const persistPersonas = (next: Persona[]) => {
    setPersonas(next);
    setProfilePreferences({ personas: next });
  };

  const startEditPersona = (persona: Persona) => {
    setEditingPersonaId(persona.id);
    setPersonaName(persona.name);
    setPersonaDescription(persona.description);
    setPersonaErrors({});
  };

  const savePersona = (event: SubmitEvent) => {
    event.preventDefault();
    const name = personaName().trim();
    const description = personaDescription().trim();
    const nextErrors: { name?: string; description?: string } = {};
    if (!name) nextErrors.name = "Give your persona a name.";
    else if (name.length > 60) {
      nextErrors.name = "Keep the name under 60 characters.";
    }
    if (description.length > 1000) {
      nextErrors.description = "Keep the description under 1000 characters.";
    }
    if (Object.keys(nextErrors).length > 0) {
      setPersonaErrors(nextErrors);
      return;
    }

    const editing = editingPersonaId();
    if (editing) {
      persistPersonas(
        personas().map((persona) =>
          persona.id === editing ? { ...persona, name, description } : persona,
        ),
      );
    } else {
      const id =
        globalThis.crypto?.randomUUID?.() ??
        `persona-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      persistPersonas([...personas(), { id, name, description }]);
    }
    resetPersonaForm();
  };

  const removePersona = (id: string) => {
    persistPersonas(personas().filter((persona) => persona.id !== id));
    if (editingPersonaId() === id) resetPersonaForm();
  };

  const checkUsername = async () => {
    const result = usernameSchema.safeParse(username());
    if (!result.success) {
      setErrors({
        ...errors(),
        username: result.error.issues[0]?.message ?? "Invalid username.",
      });
      setUsernameStatus("idle");
      return false;
    }
    clear("username");
    const value = result.data;
    const own = auth.user();
    const isOwn = Boolean(
      own?.hasUsername &&
        value.toLowerCase() === own.username.toLowerCase(),
    );
    const seq = ++usernameCheckSeq;
    setUsernameStatus("checking");
    try {
      const response = await authClient.isUsernameAvailable({
        username: value,
      });
      if (seq !== usernameCheckSeq) return false;
      if (response.error) {
        setUsernameStatus("error");
        return false;
      }
      const available = Boolean(response.data?.available) || isOwn;
      setUsernameStatus(available ? "available" : "taken");
      return available;
    } catch {
      if (seq === usernameCheckSeq) setUsernameStatus("error");
      return false;
    }
  };

  const save = async (event: SubmitEvent) => {
    event.preventDefault();
    // Ignore submit events bubbling from the persona dialog form.
    if (event.target !== event.currentTarget) return;
    const parsed = profileFormSchema.safeParse({
      username: username(),
      displayName: displayName(),
      bio: bio(),
    });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    setSaveError(null);
    setSaved(false);
    setSaving(true);
    let uploadedKey: string | null = null;
    try {
      const available = await checkUsername();
      if (!available) {
        if (usernameStatus() === "error") {
          setSaveError("Could not check that username. Try again.");
        } else {
          setErrors({ username: "That username is already taken." });
        }
        return;
      }
      let avatarPatch: string | null | undefined;
      const file = avatarFile();
      if (file) {
        const [uploaded] = await uploadFiles("avatar", { files: [file] });
        if (!uploaded) throw new Error("Avatar upload returned no file.");
        uploadedKey = uploaded.key;
        avatarPatch = uploaded.ufsUrl;
      } else if (avatarCleared()) {
        avatarPatch = null;
      }

      await auth.updateProfile({
        username: parsed.data.username,
        displayName: parsed.data.displayName,
        ...(avatarPatch !== undefined ? { avatarUrl: avatarPatch } : {}),
      });

      setProfilePreferences({
        bio: parsed.data.bio,
        followedTags: followedTags(),
        blockedTags: blockedTags(),
        defaultSort: defaultSort(),
        preferredLanguage: preferredLanguage(),
        showNsfw: showNsfw(),
        showNsfl: showNsfl(),
        blurNsfw: blurNsfw(),
      });

      setAvatarFile(null);
      setAvatarCleared(false);
      setSaved(true);
      if (savedTimer) clearTimeout(savedTimer);
      savedTimer = setTimeout(() => setSaved(false), 2000);
    } catch (error) {
      // Clean up a just-uploaded file if the account update did not land.
      if (uploadedKey) void deleteUpload(uploadedKey);
      const message =
        error instanceof Error
          ? error.message
          : "Could not save your profile.";
      if (/username/i.test(message)) {
        setErrors({ username: message });
      } else {
        setSaveError(message);
      }
    } finally {
      setSaving(false);
    }
  };

  const deleteAccount = async () => {
    setDeleting(true);
    setDeleteError(null);
    try {
      const result = await authClient.deleteUser({});
      if (result.error) {
        throw new Error(
          result.error.message ?? "Could not delete your account.",
        );
      }
      setDeleteOpen(false);
      await auth.logout();
      navigate("/", { replace: true });
    } catch (error) {
      setDeleteError(
        error instanceof Error
          ? error.message
          : "Could not delete your account.",
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div class="mx-auto max-w-2xl">
      <PageHeader
        title="My profile"
        description="Your public profile and account preferences."
      >
        <a href="/subscription" class={buttonVariants({ variant: "outline" })}>
          <CrownIcon class="size-4" />
          Manage subscription
        </a>
      </PageHeader>

      <form onSubmit={save} class="space-y-6">
        <Card>
          <CardContent class="space-y-5">
            <TagField
              id="profile-following"
              label="Following"
              value={followedTags()}
              onValueChange={setFollowedTags}
              placeholder="Follow tags…"
              description="Follow tags to show them on your home timeline."
            />

            <TagField
              id="profile-blocked"
              label="Blocked"
              icon={XIcon}
              value={blockedTags()}
              onValueChange={setBlockedTags}
              placeholder="Block tags…"
              description="Content with these tags is hidden from your timeline, catalogs, and search."
            />

            <LabeledField
              id="profile-email"
              label="Email"
              hint="This will be used for sign-in and account recovery."
            >
              <Input
                id="profile-email"
                type="email"
                value={auth.user()?.email ?? ""}
                disabled
              />
            </LabeledField>

            <AvatarField
              file={avatarFile()}
              onFileChange={(file) => {
                setAvatarError(null);
                setAvatarFile(file);
                if (file) setAvatarCleared(false);
              }}
              currentUrl={avatarUrl()}
              onRemove={() => setAvatarCleared(true)}
              error={avatarError()}
              onError={setAvatarError}
              icon={UserIcon}
              hint="PNG, JPG, or WebP up to 2 MB. Cropped to a 512×512 square."
              uploadLabel="Upload avatar"
              changeLabel="Change avatar"
            />

            <LabeledField
              id="profile-username"
              label="Username"
              hint="3–30 characters. Letters, numbers, underscores, and dots."
              error={errors().username}
              action={
                <>
                  <Show when={usernameStatus() === "checking"}>
                    <Badge variant="secondary">Checking…</Badge>
                  </Show>
                  <Show when={usernameStatus() === "available"}>
                    <Badge variant="secondary">Available</Badge>
                  </Show>
                  <Show when={usernameStatus() === "taken"}>
                    <Badge variant="destructive">Taken</Badge>
                  </Show>
                  <Show when={usernameStatus() === "error"}>
                    <Badge variant="destructive">Check failed</Badge>
                  </Show>
                </>
              }
            >
              <div class="flex gap-2">
                <Input
                  id="profile-username"
                  class="flex-1"
                  value={username()}
                  aria-invalid={errors().username ? "true" : undefined}
                  onValueChange={(value) => {
                    usernameCheckSeq += 1;
                    setUsername(value);
                    setUsernameStatus("idle");
                    clear("username");
                  }}
                />
                <Button
                  type="button"
                  variant="outline"
                  disabled={usernameStatus() === "checking"}
                  onClick={() => void checkUsername()}
                >
                  Check
                </Button>
              </div>
            </LabeledField>

            <LabeledField
              id="profile-name"
              label="Display name"
              error={errors().displayName}
            >
              <Input
                id="profile-name"
                value={displayName()}
                aria-invalid={errors().displayName ? "true" : undefined}
                onValueChange={(value) => {
                  setDisplayName(value);
                  clear("displayName");
                }}
              />
            </LabeledField>

            <LabeledField
              id="profile-bio"
              label="About me"
              hint="This will be displayed in your profile. Supports Markdown."
              error={errors().bio}
            >
              <Textarea
                id="profile-bio"
                value={bio()}
                placeholder="Tell readers a little about yourself…"
                aria-invalid={errors().bio ? "true" : undefined}
                onInput={(event) => {
                  setBio(event.currentTarget.value);
                  clear("bio");
                }}
                rows={4}
              />
            </LabeledField>

            <div class="space-y-2">
              <div class="space-y-0.5">
                <p class="text-sm font-medium">Theme</p>
                <p class="text-muted-foreground text-xs">
                  Pick the theme that fits your desk. Changes apply immediately.
                </p>
              </div>
              <ThemePicker />
            </div>

            <Dialog
              open={personasOpen()}
              onOpenChange={(open) => {
                if (open) setPersonasOpen(true);
                else closePersonas();
              }}
            >
              <DialogTrigger
                render={(partProps) => (
                  <Button
                    {...partProps}
                    type="button"
                    variant="outline"
                    class="w-full"
                  >
                    <UsersIcon class="size-4" />
                    Edit personas
                    <Show when={personas().length > 0}>
                      <Badge variant="secondary" class="ml-auto">
                        {personas().length}
                      </Badge>
                    </Show>
                  </Button>
                )}
              />
              <DialogContent class="sm:max-w-lg">
                <DialogHeader>
                  <DialogTitle>Personas</DialogTitle>
                  <DialogDescription>
                    Manage the identities you use when chatting with bots.
                  </DialogDescription>
                </DialogHeader>

                <div class="space-y-4">
                  <Show
                    when={personas().length > 0}
                    fallback={
                      <div class="text-muted-foreground grid place-items-center gap-2 rounded-lg border border-dashed p-6 text-center text-xs">
                        <UsersIcon class="size-5" />
                        <p>No personas yet. Add one below.</p>
                      </div>
                    }
                  >
                    <div class="max-h-56 space-y-2 overflow-y-auto pr-1">
                      <For each={personas()}>
                        {(persona) => (
                          <div class="flex items-start gap-3 rounded-lg border p-3">
                            <span class="bg-muted text-muted-foreground grid size-8 shrink-0 place-items-center rounded-full text-xs font-medium">
                              {getInitials(persona.name)}
                            </span>
                            <div class="min-w-0 flex-1 space-y-0.5">
                              <p class="truncate text-sm font-medium">
                                {persona.name}
                              </p>
                              <Show when={persona.description}>
                                <p class="text-muted-foreground line-clamp-2 text-xs whitespace-pre-line">
                                  {persona.description}
                                </p>
                              </Show>
                            </div>
                            <div class="flex shrink-0 items-center gap-1">
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                aria-label={`Edit ${persona.name}`}
                                onClick={() => startEditPersona(persona)}
                              >
                                <PencilIcon class="size-4" />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                aria-label={`Delete ${persona.name}`}
                                onClick={() => removePersona(persona.id)}
                              >
                                <TrashIcon class="size-4" />
                              </Button>
                            </div>
                          </div>
                        )}
                      </For>
                    </div>
                  </Show>

                  <form
                    onSubmit={savePersona}
                    class="space-y-3 rounded-lg border p-3"
                  >
                    <div class="flex items-center justify-between gap-2">
                      <p class="text-sm font-medium">
                        {editingPersonaId() ? "Edit persona" : "New persona"}
                      </p>
                      <Show when={editingPersonaId()}>
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          onClick={resetPersonaForm}
                        >
                          Cancel edit
                        </Button>
                      </Show>
                    </div>

                    <LabeledField
                      id="persona-name"
                      label="Name"
                      error={personaErrors().name}
                    >
                      <Input
                        id="persona-name"
                        value={personaName()}
                        placeholder="e.g. Alex"
                        aria-invalid={
                          personaErrors().name ? "true" : undefined
                        }
                        onValueChange={(value) => {
                          setPersonaName(value);
                          setPersonaErrors((current) => ({
                            ...current,
                            name: undefined,
                          }));
                        }}
                      />
                    </LabeledField>

                    <LabeledField
                      id="persona-description"
                      label="Description"
                      hint="Who are you in the story? Shared with bots as context."
                      error={personaErrors().description}
                    >
                      <Textarea
                        id="persona-description"
                        rows={3}
                        value={personaDescription()}
                        placeholder="Appearance, background, anything the bot should know…"
                        aria-invalid={
                          personaErrors().description ? "true" : undefined
                        }
                        onInput={(event) => {
                          setPersonaDescription(event.currentTarget.value);
                          setPersonaErrors((current) => ({
                            ...current,
                            description: undefined,
                          }));
                        }}
                      />
                    </LabeledField>

                    <Button
                      type="submit"
                      class="w-full"
                      variant={editingPersonaId() ? "default" : "secondary"}
                    >
                      {editingPersonaId() ? "Save persona" : "Add persona"}
                    </Button>
                  </form>
                </div>

                <DialogFooter>
                  <Button type="button" variant="outline" onClick={closePersonas}>
                    Done
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>

            <LabeledField
              id="profile-sort"
              label="Default sort"
              hint="The default return order of results in search pages."
            >
              <Select
                value={defaultSort()}
                onValueChange={(value) => {
                  if (value === "latest" || value === "alphabetical") {
                    setDefaultSort(value);
                  }
                }}
                items={SORT_ITEMS}
              >
                <SelectTrigger
                  id="profile-sort"
                  class="h-10 w-full justify-between rounded-lg px-3 font-normal data-[size=default]:h-10"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <For each={SORT_ITEMS}>
                    {(option) => (
                      <SelectItem value={option.value} label={option.label}>
                        {option.label}
                      </SelectItem>
                    )}
                  </For>
                </SelectContent>
              </Select>
            </LabeledField>

            <LabeledField
              id="profile-language"
              label="Preferred language"
              hint="If selected, only content in this language will be shown in search. Some languages have far fewer cards, so check the language filter in search first."
            >
              <Select
                value={preferredLanguage() || ANY_LANGUAGE}
                onValueChange={(value) => {
                  setPreferredLanguage(value === ANY_LANGUAGE ? "" : (value ?? ""));
                }}
                items={LANGUAGE_ITEMS}
              >
                <SelectTrigger
                  id="profile-language"
                  class="h-10 w-full justify-between rounded-lg px-3 font-normal data-[size=default]:h-10"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <For each={LANGUAGE_ITEMS}>
                    {(option) => (
                      <SelectItem value={option.value} label={option.label}>
                        {option.label}
                      </SelectItem>
                    )}
                  </For>
                </SelectContent>
              </Select>
            </LabeledField>

            <Show when={saveError()}>
              {(message) => (
                <p class="text-destructive text-sm" role="alert">
                  {message()}
                </p>
              )}
            </Show>

            <Button type="submit" class="w-full" disabled={saving()}>
              {saving() ? "Updating…" : "Update profile"}
            </Button>

            <Show when={saved()}>
              <p
                class="text-muted-foreground text-center text-xs"
                role="status"
              >
                Profile updated.
              </p>
            </Show>

            <p class="text-muted-foreground text-center text-xs">
              Display name, username, and avatar save to your account. Bio and
              content preferences are stored in this browser.
            </p>
          </CardContent>
        </Card>

        <Card>
          <Collapsible
            open={advancedOpen()}
            onOpenChange={setAdvancedOpen}
            class="space-y-4"
          >
            <CollapsibleTrigger class="focus-visible:ring-ring/50 flex w-full items-center justify-between gap-2 px-(--card-spacing) text-left text-sm font-medium outline-none focus-visible:ring-3">
              <span>Advanced</span>
              <ChevronDownIcon
                class={cn(
                  "text-muted-foreground size-4 transition-transform",
                  advancedOpen() && "rotate-180",
                )}
              />
            </CollapsibleTrigger>

            <CollapsibleContent>
              <CardContent class="space-y-5">
                <SegmentedSetting
                  label="NSFW content"
                  value={showNsfw() ? "show" : "hide"}
                  options={[
                    { value: "hide", label: "Show SFW only" },
                    { value: "show", label: "Show NSFW" },
                  ]}
                  onChange={(value) => setShowNsfw(value === "show")}
                  hint="Whether NSFW bots and lorebooks appear in search and browse results."
                />

                <SegmentedSetting
                  label="NSFL content"
                  value={showNsfl() ? "show" : "hide"}
                  options={[
                    { value: "hide", label: "Show SFL only" },
                    { value: "show", label: "Show NSFL" },
                  ]}
                  onChange={(value) => setShowNsfl(value === "show")}
                  hint="Whether or not to show NSFL content in search."
                />

                <SegmentedSetting
                  label="Blur NSFW images"
                  value={blurNsfw() ? "blur" : "clear"}
                  options={[
                    { value: "blur", label: "Blur NSFW images" },
                    { value: "clear", label: "Unblur NSFW images" },
                  ]}
                  onChange={(value) => setBlurNsfw(value === "blur")}
                  hint="Whether to blur NSFW images. Takes effect on a brief delay due to caching."
                />

                <div class="space-y-2 border-t pt-4">
                  <p class="text-sm font-medium">Delete account</p>
                  <p class="text-muted-foreground text-xs">
                    Permanently remove your account, profile, and content. This
                    cannot be undone.
                  </p>

                  <AlertDialog
                    open={deleteOpen()}
                    onOpenChange={setDeleteOpen}
                  >
                    <AlertDialogTrigger
                      render={(partProps) => (
                        <Button
                          {...partProps}
                          type="button"
                          variant="outline"
                          class="w-full border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
                        >
                          <TrashIcon class="size-4" />
                          Permanently delete account
                        </Button>
                      )}
                    />
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>
                          Permanently delete your account?
                        </AlertDialogTitle>
                        <AlertDialogDescription>
                          This removes your profile and signs you out. This
                          cannot be undone.
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <Show when={deleteError()}>
                        {(message) => (
                          <p class="text-destructive text-sm" role="alert">
                            {message()}
                          </p>
                        )}
                      </Show>
                      <AlertDialogFooter>
                        <AlertDialogCancel type="button" disabled={deleting()}>
                          Cancel
                        </AlertDialogCancel>
                        <Button
                          type="button"
                          variant="destructive"
                          disabled={deleting()}
                          onClick={() => void deleteAccount()}
                        >
                          {deleting() ? "Deleting…" : "Delete account"}
                        </Button>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                </div>
              </CardContent>
            </CollapsibleContent>
          </Collapsible>
        </Card>
      </form>
    </div>
  );
}
