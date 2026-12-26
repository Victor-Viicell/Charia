import { useNavigate } from "@solidjs/router";
import {
  For,
  Show,
  createEffect,
  createSignal,
  onCleanup,
  untrack,
} from "solid-js";

import { AvatarField } from "~/components/avatar-field";
import { ConfirmDialog } from "~/components/confirm-dialog";
import { LabeledField } from "~/components/form-field";
import { PersonasDialog } from "~/components/personas-dialog";
import {
  CrownIcon,
  PlusIcon,
  TrashIcon,
  UserIcon,
  UsersIcon,
  XIcon,
} from "~/components/icons";
import { getInitials } from "~/components/layout/app-shell";
import { PageHeader } from "~/components/page-header";
import { TagField } from "~/components/tag-field";
import { ThemePicker } from "~/components/theme-picker";
import { Badge } from "~/components/ui/badge";
import { Button, buttonVariants } from "~/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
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
import { loadPersonas, personas } from "~/lib/personas";
import { profilePreferences, setProfilePreferences } from "~/lib/profile-preferences";
import { useUnsavedChangesGuard } from "~/lib/unsaved-changes";
import {
  fieldErrors,
  profileFormSchema,
  usernameSchema,
} from "~/lib/schemas";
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
                  "flex min-w-0 flex-1 items-center justify-center rounded-md px-2 py-1.5 text-center text-sm leading-tight font-medium wrap-break-word transition-colors sm:px-3",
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
  // Initial seeds only; later changes are written explicitly on save.
  const stored = untrack(profilePreferences);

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

  const [personasOpen, setPersonasOpen] = createSignal(false);
  const [personasLoading, setPersonasLoading] = createSignal(false);
  const [personasError, setPersonasError] = createSignal<string | null>(null);

  createEffect(
    () => auth.user()?.email,
    (email) => {
      if (!email) return;
      setPersonasLoading(true);
      setPersonasError(null);
      void loadPersonas(email, true)
        .catch((error) =>
          setPersonasError(
            error instanceof Error
              ? error.message
              : "Could not load your personas.",
          ),
        )
        .finally(() => setPersonasLoading(false));
    },
  );

  const [avatarFile, setAvatarFile] = createSignal<File | null>(null);
  const [avatarCleared, setAvatarCleared] = createSignal(false);
  const [avatarError, setAvatarError] = createSignal<string | null>(null);

  const [accountDeleted, setAccountDeleted] = createSignal(false);
  const unsavedGuard = useUnsavedChangesGuard(() => {
    if (accountDeleted()) return false;
    const user = auth.user();
    const prefs = profilePreferences();
    return (
      username().trim() !== (user?.username ?? "") ||
      displayName().trim() !== (user?.displayName ?? "") ||
      bio().trim() !== prefs.bio.trim() ||
      followedTags().join("\u0000") !== prefs.followedTags.join("\u0000") ||
      blockedTags().join("\u0000") !== prefs.blockedTags.join("\u0000") ||
      defaultSort() !== prefs.defaultSort ||
      preferredLanguage() !== prefs.preferredLanguage ||
      showNsfw() !== prefs.showNsfw ||
      showNsfl() !== prefs.showNsfl ||
      blurNsfw() !== prefs.blurNsfw ||
      avatarFile() !== null ||
      avatarCleared()
    );
  });

  const [saved, setSaved] = createSignal(false);
  const [saving, setSaving] = createSignal(false);
  const [saveError, setSaveError] = createSignal<string | null>(null);
  const { errors, setErrors, clear } = createFormErrors();

  const [deleteOpen, setDeleteOpen] = createSignal(false);

  let savedTimer: ReturnType<typeof setTimeout> | undefined;
  onCleanup(() => {
    if (savedTimer) clearTimeout(savedTimer);
  });

  const avatarUrl = () =>
    avatarCleared() ? null : (auth.user()?.avatarUrl ?? null);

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
    const result = await authClient.deleteUser({});
    if (result.error) {
      throw new Error(
        result.error.message ?? "Could not delete your account.",
      );
    }
    await auth.logout();
    setAccountDeleted(true);
    navigate("/", { replace: true });
  };

  return (
    <div class="mx-auto max-w-3xl">
      <PageHeader
        title="My profile"
        description="Your public profile and account preferences."
      >
        <a href="/subscription" class={buttonVariants({ variant: "outline" })}>
          <CrownIcon class="size-4" />
          Manage subscription
        </a>
        <Button
          type="submit"
          form="profile-form"
          class="shrink-0 sm:min-w-36"
          disabled={saving()}
        >
          {saving() ? "Updating…" : "Update profile"}
        </Button>
      </PageHeader>

      <Show when={saveError() || saved()}>
        <div class="mb-4 space-y-1">
          <Show when={saveError()}>
            {(message) => (
              <p class="text-destructive text-sm" role="alert">
                {message()}
              </p>
            )}
          </Show>
          <Show when={saved()}>
            <p class="font-medium" role="status">
              Profile updated.
            </p>
          </Show>
        </div>
      </Show>

      <form id="profile-form" onSubmit={save} class="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Profile</CardTitle>
            <CardDescription>
              How you appear to other readers and creators.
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
                  currentUrl={avatarUrl()}
                  onRemove={() => setAvatarCleared(true)}
                  error={avatarError()}
                  onError={setAvatarError}
                  icon={UserIcon}
                  hint="PNG, JPG, or WebP up to 2 MB. Cropped to a 512×512 square."
                  uploadLabel="Upload avatar"
                  changeLabel="Change avatar"
                />

                <div class="grid gap-4 sm:grid-cols-2">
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
            </div>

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

                <LabeledField
                  id="profile-email"
                  label="Email"
                  hint="Used for sign-in and account recovery."
                >
                  <Input
                    id="profile-email"
                    type="email"
                    value={auth.user()?.email ?? ""}
                    disabled
                  />
                </LabeledField>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Content & feed</CardTitle>
                <CardDescription>
                  Choose what appears in your timeline, catalogs, and search.
                </CardDescription>
              </CardHeader>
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

                <div class="grid gap-4 sm:grid-cols-2">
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
                            <SelectItem
                              value={option.value}
                              label={option.label}
                            >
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
                    hint="If selected, only content in this language will be shown in search."
                  >
                    <Select
                      value={preferredLanguage() || ANY_LANGUAGE}
                      onValueChange={(value) => {
                        setPreferredLanguage(
                          value === ANY_LANGUAGE ? "" : (value ?? ""),
                        );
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
                            <SelectItem
                              value={option.value}
                              label={option.label}
                            >
                              {option.label}
                            </SelectItem>
                          )}
                        </For>
                      </SelectContent>
                    </Select>
                  </LabeledField>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Personas</CardTitle>
                <CardDescription>
                  The identities you use when chatting with bots.
                </CardDescription>
                <CardAction>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setPersonasOpen(true)}
                  >
                    <PlusIcon class="size-4" />
                    {personas().length > 0 ? "Manage" : "New persona"}
                  </Button>
                </CardAction>
              </CardHeader>
                <CardContent class="space-y-3">
                  <Show when={personasError()}>
                    {(message) => (
                      <p class="text-destructive text-sm" role="alert">
                        {message()}
                      </p>
                    )}
                  </Show>
                  <Show
                    when={!personasLoading() || personas().length > 0}
                    fallback={
                      <p class="text-muted-foreground text-sm">
                        Loading personas…
                      </p>
                    }
                  >
                    <Show
                      when={personas().length > 0}
                      fallback={
                        <div class="text-muted-foreground grid place-items-center gap-2 rounded-lg border border-dashed p-6 text-center text-xs">
                          <UsersIcon class="size-5" />
                          <p>No personas yet. Create one to get started.</p>
                        </div>
                      }
                    >
                      <div class="grid gap-3 sm:grid-cols-2">
                        <For each={personas().slice(0, 4)}>
                          {(persona) => (
                            <div class="flex items-start gap-3 rounded-lg border p-3">
                              <Show
                                when={persona.avatarUrl}
                                fallback={
                                  <span class="bg-muted text-muted-foreground grid size-8 shrink-0 place-items-center rounded-full text-xs font-medium">
                                    {getInitials(persona.name)}
                                  </span>
                                }
                              >
                                {(src) => (
                                  <img
                                    src={src() ?? ""}
                                    alt=""
                                    class="size-8 shrink-0 rounded-full object-cover"
                                  />
                                )}
                              </Show>
                              <div class="min-w-0 flex-1 space-y-0.5">
                                <p class="truncate text-sm font-medium">
                                  {persona.name}
                                </p>
                                <Show when={persona.isDefault}>
                                  <p class="text-muted-foreground text-[11px]">
                                    Default persona
                                  </p>
                                </Show>
                                <Show when={persona.description}>
                                  <p class="text-muted-foreground line-clamp-2 text-xs whitespace-pre-line">
                                    {persona.description}
                                  </p>
                                </Show>
                              </div>
                            </div>
                          )}
                        </For>
                      </div>
                      <Show when={personas().length > 4}>
                        <p class="text-muted-foreground mt-2 text-xs">
                          +{personas().length - 4} more — open Manage to edit.
                        </p>
                      </Show>
                    </Show>
                  </Show>
                </CardContent>
              </Card>

            <PersonasDialog
              open={personasOpen()}
              onOpenChange={setPersonasOpen}
            />

            <Card>
              <CardHeader>
                <CardTitle>Appearance</CardTitle>
                <CardDescription>
                  Pick the theme that fits your desk. Changes apply immediately.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <ThemePicker />
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Privacy & content</CardTitle>
                <CardDescription>
                  Control what content is shown across Charia.
                </CardDescription>
              </CardHeader>
              <CardContent class="grid gap-5 sm:grid-cols-2">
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

                <div class="sm:col-span-2">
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
                </div>
              </CardContent>
            </Card>

            <Card class="ring-destructive/25">
              <CardHeader>
                <CardTitle class="text-destructive">Danger zone</CardTitle>
                <CardDescription>
                  Permanently remove your account, profile, and content. This
                  cannot be undone.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Button
                  type="button"
                  variant="outline"
                  class="w-full border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive sm:w-auto"
                  onClick={() => setDeleteOpen(true)}
                >
                  <TrashIcon class="size-4" />
                  Permanently delete account
                </Button>
                <ConfirmDialog
                  open={deleteOpen()}
                  onOpenChange={setDeleteOpen}
                  title="Permanently delete your account?"
                  description="This removes your profile, content, and sessions, and signs you out. This cannot be undone."
                  confirmLabel="Delete account"
                  onConfirm={deleteAccount}
                />
              </CardContent>
            </Card>
          </form>

      <ConfirmDialog
        open={unsavedGuard.open()}
        onOpenChange={(open) => {
          if (!open) unsavedGuard.keepEditing();
        }}
        title="Discard unsaved changes?"
        description="Your profile changes haven't been saved yet."
        confirmLabel="Discard changes"
        cancelLabel="Keep editing"
        onConfirm={() => unsavedGuard.leave()}
      />
    </div>
  );
}
