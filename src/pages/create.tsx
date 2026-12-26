import { useNavigate } from "@solidjs/router";
import { For, Show, createEffect, createMemo, createSignal, onSettled } from "solid-js";

import { AvatarField } from "~/components/avatar-field";
import { BehaviorSettingsFields } from "~/components/behavior-settings";
import { ConfirmDialog } from "~/components/confirm-dialog";
import { EntryList, createEntryDraft, type LorebookEntryDraft } from "~/components/entry-list";
import { FieldError, LabeledField } from "~/components/form-field";
import { PromptSectionsPreview } from "~/components/prompt-sections-preview";
import { TokenHint } from "~/components/token-count";
import {
  GreetingList,
  createGreetingDraft,
  type GreetingDraft,
} from "~/components/greeting-list";
import {
  BookIcon,
  BotIcon,
  EyeIcon,
  LanguagesIcon,
  PlusIcon,
  SettingsIcon,
  SlidersIcon,
  SparklesIcon,
  TriangleAlertIcon,
} from "~/components/icons";
import { ImageCropDialog } from "~/components/image-crop-dialog";
import {
  LorebookLinkField,
  type LinkedLorebook,
} from "~/components/lorebook-link-field";
import { PageHeader } from "~/components/page-header";
import { TagField } from "~/components/tag-field";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import {
  Card,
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
import { Switch } from "~/components/ui/switch";
import { Textarea } from "~/components/ui/textarea";
import { VisibilitySelect } from "~/components/visibility-select";
import {
  DEFAULT_BEHAVIOR,
  type BehaviorSettings,
} from "~/lib/behavior";
import { loadTags } from "~/lib/tags";
import { LANGUAGES } from "~/lib/catalog";
import {
  CHARACTER_TEMPLATES,
  DEFAULT_TEMPLATE_ID,
  SIMPLE_TEMPLATE,
  findTemplate,
} from "~/lib/character-templates";
import { createFormErrors } from "~/lib/forms";
import { parseBotFile } from "~/lib/bot-file";
import { parseLorebookFile } from "~/lib/lorebook-file";
import { createBot, createLorebook, deleteUpload, ApiError } from "~/lib/content";
import { isUploadableImage } from "~/lib/image";
import { cn } from "~/lib/utils";
import { buildPromptSections } from "~/lib/prompt-sections";
import type { MacroContext } from "~/lib/macros";
import {
  clearBotDraft,
  clearLorebookDraft,
  loadBotDraft,
  loadLorebookDraft,
  saveBotDraft,
  saveLorebookDraft,
  type BotDraftFields,
  type LorebookDraftFields,
} from "~/lib/drafts";
import { useUnsavedChangesGuard } from "~/lib/unsaved-changes";
import {
  DEFAULT_LOREBOOK_SETTINGS,
  botFormSchema,
  fieldErrors,
  lorebookFormSchema,
  type BotFormValues,
  type LorebookFormValues,
  type LorebookSettings,
  type Visibility,
} from "~/lib/schemas";
import { uploadFiles } from "~/lib/uploadthing";

/** Language used for a bot's greetings before the creator adds more. */
const DEFAULT_LANGUAGE = "English";


/** Whether any greeting (in any language) has been written. */
function greetingsHaveText(
  greetings: BotDraftFields["greetings"],
): boolean {
  const raw = greetings as unknown;
  // Tolerate legacy drafts that stored a flat array before languages existed.
  if (Array.isArray(raw)) {
    return raw.some((item) => Boolean((item as { text?: string })?.text?.trim()));
  }
  return Object.values(raw ?? {}).some(
    (list) =>
      Array.isArray(list) &&
      list.some((item) => Boolean(item?.text?.trim())),
  );
}

/** Convert a stored draft's greetings (new map or legacy array) for the form. */
function normalizeDraftGreetings(fields: BotDraftFields): {
  languages: string[];
  greetings: Record<string, GreetingDraft[]>;
  defaults: Record<string, string>;
  active: string;
} {
  const raw = fields.greetings as unknown;

  // Legacy drafts stored a flat, single-language array.
  if (Array.isArray(raw)) {
    const list = raw.length ? (raw as GreetingDraft[]) : [createGreetingDraft()];
    const legacyDefault = (fields as { defaultGreetingId?: string })
      .defaultGreetingId;
    return {
      languages: [DEFAULT_LANGUAGE],
      greetings: { [DEFAULT_LANGUAGE]: list },
      defaults: {
        [DEFAULT_LANGUAGE]:
          legacyDefault && list.some((g) => g.id === legacyDefault)
            ? legacyDefault
            : list[0].id,
      },
      active: DEFAULT_LANGUAGE,
    };
  }

  const map = (raw as Record<string, GreetingDraft[]>) ?? {};
  const languages = fields.languages?.length
    ? [...fields.languages]
    : [DEFAULT_LANGUAGE];
  const greetings: Record<string, GreetingDraft[]> = {};
  const defaults: Record<string, string> = { ...(fields.defaultGreetingIds ?? {}) };
  for (const language of languages) {
    const list = map[language]?.length ? map[language] : [createGreetingDraft()];
    greetings[language] = list;
    if (!defaults[language] || !list.some((g) => g.id === defaults[language])) {
      defaults[language] = list[0].id;
    }
  }
  const active = languages.includes(fields.activeLanguage)
    ? fields.activeLanguage
    : languages[0];
  return { languages, greetings, defaults, active };
}

/** Consider a draft worth restoring once it has any real content. */
function draftIsMeaningful(
  fields: BotDraftFields,
  avatar: File | null,
): boolean {
  return Boolean(
    avatar ||
      fields.name.trim() ||
      fields.tagline.trim() ||
      fields.creatorNote.trim() ||
      fields.inChatName.trim() ||
      fields.tags.length > 0 ||
      fields.scenario.trim() ||
      fields.customInstruction.trim() ||
      fields.description.trim() !== SIMPLE_TEMPLATE.trim() ||
      Boolean(fields.lorebooks?.length || fields.lorebook) ||
      greetingsHaveText(fields.greetings),
  );
}

/** Full bot creation form: Info (card-facing) + Definition (behaviour). */
export function CreateBotPage() {
  const navigate = useNavigate();
  const { errors, setErrors, clear } = createFormErrors();

  const [avatarPreview, setAvatarPreview] = createSignal<string | null>(null);
  const [avatarViewerOpen, setAvatarViewerOpen] = createSignal(false);
  const [avatarStatus, setAvatarStatus] = createSignal<
    "idle" | "uploading"
  >("idle");
  const [avatarError, setAvatarError] = createSignal<string | null>(null);
  // Object URL of the image currently being cropped; `null` closes the dialog.
  const [cropSource, setCropSource] = createSignal<string | null>(null);
  let cropObjectUrl: string | null = null;
  const [fileInput, setFileInput] = createSignal<HTMLInputElement>();
  const [botFileInput, setBotFileInput] = createSignal<HTMLInputElement>();
  const [importError, setImportError] = createSignal<string | null>(null);
  const [submitting, setSubmitting] = createSignal(false);
  const [submitError, setSubmitError] = createSignal<string | null>(null);
  const [published, setPublished] = createSignal(false);

  // The resized WebP is held locally until the form is submitted, so
  // abandoning the form never uploads (or orphans) a file.
  const [avatarFile, setAvatarFile] = createSignal<File | null>(null);
  let avatarObjectUrl: string | null = null;
  onSettled(() => () => {
    if (avatarObjectUrl) URL.revokeObjectURL(avatarObjectUrl);
    if (cropObjectUrl) URL.revokeObjectURL(cropObjectUrl);
  });

  const setAvatarLocalPreview = (file: File | null) => {
    if (avatarObjectUrl) {
      URL.revokeObjectURL(avatarObjectUrl);
      avatarObjectUrl = null;
    }
    if (!file) {
      setAvatarPreview(null);
      return;
    }
    avatarObjectUrl = URL.createObjectURL(file);
    setAvatarPreview(avatarObjectUrl);
  };

  const [name, setName] = createSignal("");
  const [tagline, setTagline] = createSignal("");
  const [creatorNote, setCreatorNote] = createSignal("");
  const [inChatName, setInChatName] = createSignal("");
  const [tags, setTags] = createSignal<string[]>([]);
  const [visibility, setVisibility] = createSignal<Visibility>("public");
  const [anonymous, setAnonymous] = createSignal(false);
  const [nsfw, setNsfw] = createSignal(false);

  const [description, setDescription] = createSignal(SIMPLE_TEMPLATE);
  const [templateId, setTemplateId] = createSignal(DEFAULT_TEMPLATE_ID);
  const [scenario, setScenario] = createSignal("");

  const applyTemplate = (id: string) => {
    const template = findTemplate(id);
    if (!template) return;
    setTemplateId(id);
    setDescription(template.text);
    clear("description");
  };
  const initialGreeting = createGreetingDraft();
  const [languages, setLanguages] = createSignal<string[]>([DEFAULT_LANGUAGE]);
  const [activeLanguage, setActiveLanguage] = createSignal(DEFAULT_LANGUAGE);
  const [greetingsByLang, setGreetingsByLang] = createSignal<
    Record<string, GreetingDraft[]>
  >({ [DEFAULT_LANGUAGE]: [initialGreeting] });
  const [defaultsByLang, setDefaultsByLang] = createSignal<
    Record<string, string>
  >({ [DEFAULT_LANGUAGE]: initialGreeting.id });
  const [linkedLorebooks, setLinkedLorebooks] = createSignal<LinkedLorebook[]>(
    [],
  );

  const activeGreetings = () => greetingsByLang()[activeLanguage()] ?? [];
  const activeDefaultId = () =>
    defaultsByLang()[activeLanguage()] ?? activeGreetings()[0]?.id ?? "";

  const setActiveGreetings = (next: GreetingDraft[]) =>
    setGreetingsByLang((prev) => ({ ...prev, [activeLanguage()]: next }));
  const setActiveDefault = (id: string) =>
    setDefaultsByLang((prev) => ({ ...prev, [activeLanguage()]: id }));

  /** A language only counts as covered once at least one greeting has text. */
  const hasGreeting = (language: string) =>
    (greetingsByLang()[language] ?? []).some(
      (greeting) => greeting.text.trim().length > 0,
    );
  const missingGreetingLanguages = createMemo(() =>
    languages().filter((language) => !hasGreeting(language)),
  );
  /** "Spanish and French have no greetings and will be left out…" */
  const missingGreetingSummary = () => {
    const missing = missingGreetingLanguages();
    if (missing.length === 0) return "";
    const list =
      missing.length === 1
        ? missing[0]
        : `${missing.slice(0, -1).join(", ")} and ${missing[missing.length - 1]}`;
    return missing.length === 1
      ? `${list} has no greeting and will be left out when you publish.`
      : `${list} have no greetings and will be left out when you publish.`;
  };

  /** Keep the greeting maps in sync when languages are added or removed. */
  const syncLanguages = (next: string[]) => {
    const greetings = { ...greetingsByLang() };
    const defaults = { ...defaultsByLang() };

    for (const language of next) {
      if (!greetings[language] || greetings[language].length === 0) {
        const draft = createGreetingDraft();
        greetings[language] = [draft];
        defaults[language] = draft.id;
      } else if (!defaults[language]) {
        defaults[language] = greetings[language][0].id;
      }
    }
    for (const language of Object.keys(greetings)) {
      if (!next.includes(language)) {
        delete greetings[language];
        delete defaults[language];
      }
    }

    setGreetingsByLang(greetings);
    setDefaultsByLang(defaults);
    setLanguages(next);
    setActiveLanguage((current) =>
      next.includes(current) ? current : (next[0] ?? ""),
    );
  };
  const [behavior, setBehavior] = createSignal<BehaviorSettings>({
    ...DEFAULT_BEHAVIOR,
  });
  const [customInstruction, setCustomInstruction] = createSignal("");
  const [showPrompt, setShowPrompt] = createSignal(false);

  const promptPreviewSections = createMemo(() =>
    buildPromptSections({
      speaker: inChatName().trim() || name().trim() || "Assistant",
      description: description(),
      scenario: scenario(),
      behavior: behavior(),
      customInstruction: customInstruction(),
    }),
  );
  const promptPreviewMacros = createMemo<MacroContext>(() => ({
    user: "User",
    char: inChatName().trim() || name().trim() || "Assistant",
    description: description(),
    scenario: scenario(),
  }));

  const closeCrop = () => {
    setCropSource(null);
    if (cropObjectUrl) {
      URL.revokeObjectURL(cropObjectUrl);
      cropObjectUrl = null;
    }
  };

  const pickAvatar = (event: Event) => {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    // Reset so picking the same file again still fires `change`.
    input.value = "";
    if (!file) return;

    setAvatarError(null);
    if (!isUploadableImage(file)) {
      setAvatarError("Choose an image file under 10 MB.");
      return;
    }

    if (cropObjectUrl) URL.revokeObjectURL(cropObjectUrl);
    cropObjectUrl = URL.createObjectURL(file);
    setCropSource(cropObjectUrl);
  };

  const acceptCrop = (blob: Blob) => {
    // The cropped square is held locally; the upload happens on submit.
    const file = new File([blob], "avatar.webp", { type: "image/webp" });
    closeCrop();
    setAvatarFile(file);
    setAvatarLocalPreview(file);
  };

  const clearAvatar = () => {
    setAvatarFile(null);
    setAvatarLocalPreview(null);
    setAvatarError(null);
    const input = fileInput();
    if (input) input.value = "";
  };

  // --- Draft persistence (IndexedDB) -------------------------------------- //
  const [restored, setRestored] = createSignal(false);
  let hydrated = false;
  let saveTimer: ReturnType<typeof setTimeout> | undefined;

  const draftSnapshot = createMemo(() => ({
    fields: {
      name: name(),
      tagline: tagline(),
      creatorNote: creatorNote(),
      inChatName: inChatName(),
      tags: tags(),
      visibility: visibility(),
      anonymous: anonymous(),
      nsfw: nsfw(),
      description: description(),
      templateId: templateId(),
      scenario: scenario(),
      languages: languages(),
      greetings: Object.fromEntries(
        Object.entries(greetingsByLang()).map(([language, list]) => [
          language,
          list.map(({ id, text, label }) => ({ id, text, label })),
        ]),
      ),
      defaultGreetingIds: defaultsByLang(),
      activeLanguage: activeLanguage(),
      behavior: behavior() as unknown as Record<string, string>,
      customInstruction: customInstruction(),
      lorebooks: linkedLorebooks(),
    } satisfies BotDraftFields,
    avatar: avatarFile(),
  }));

  const unsavedGuard = useUnsavedChangesGuard(
    () =>
      !published() &&
      draftIsMeaningful(draftSnapshot().fields, draftSnapshot().avatar),
  );

  const resetToBlank = () => {
    setName("");
    setTagline("");
    setCreatorNote("");
    setInChatName("");
    setTags([]);
    setVisibility("public");
    setAnonymous(false);
    setNsfw(false);
    setDescription(SIMPLE_TEMPLATE);
    setTemplateId(DEFAULT_TEMPLATE_ID);
    setScenario("");
    const fresh = [createGreetingDraft()];
    setLanguages([DEFAULT_LANGUAGE]);
    setActiveLanguage(DEFAULT_LANGUAGE);
    setGreetingsByLang({ [DEFAULT_LANGUAGE]: fresh });
    setDefaultsByLang({ [DEFAULT_LANGUAGE]: fresh[0].id });
    setBehavior({ ...DEFAULT_BEHAVIOR });
    setCustomInstruction("");
    setLinkedLorebooks([]);
    clearAvatar();
    setRestored(false);
    setPublished(false);
    void clearBotDraft().catch(() => undefined);
  };

  onSettled(() => {
    void (async () => {
      try {
        const draft = await loadBotDraft();
        if (draft && draftIsMeaningful(draft.fields, draft.avatar)) {
          const f = draft.fields;
          const normalized = normalizeDraftGreetings(f);
          setName(f.name);
          setTagline(f.tagline);
          setCreatorNote(f.creatorNote);
          setInChatName(f.inChatName);
          setTags(f.tags);
          setVisibility(f.visibility);
          setAnonymous(f.anonymous);
          setNsfw(f.nsfw);
          setDescription(f.description);
          setTemplateId(f.templateId || DEFAULT_TEMPLATE_ID);
          setScenario(f.scenario);
          setLanguages(normalized.languages);
          setGreetingsByLang(normalized.greetings);
          setDefaultsByLang(normalized.defaults);
          setActiveLanguage(normalized.active);
          setBehavior(
            { ...DEFAULT_BEHAVIOR, ...f.behavior } as BehaviorSettings,
          );
          setCustomInstruction(f.customInstruction ?? "");
          setLinkedLorebooks(
            f.lorebooks ?? (f.lorebook ? [f.lorebook] : []),
          );
          if (draft.avatar) {
            setAvatarFile(draft.avatar);
            setAvatarLocalPreview(draft.avatar);
          }
          setRestored(true);
        }
      } catch {
        // Drafts are best-effort; ignore storage failures.
      } finally {
        hydrated = true;
      }
    })();
  });

  createEffect(
    () => draftSnapshot(),
    (snapshot) => {
      if (!hydrated) return;
      if (saveTimer) clearTimeout(saveTimer);
      saveTimer = setTimeout(() => {
        if (draftIsMeaningful(snapshot.fields, snapshot.avatar)) {
          void saveBotDraft(snapshot).catch(() => undefined);
        } else {
          void clearBotDraft().catch(() => undefined);
        }
      }, 600);
    },
  );

  onSettled(() => () => {
    if (saveTimer) clearTimeout(saveTimer);
  });

  /**
   * Assemble canonical bot values from the form. Languages with no greeting
   * text are dropped, matching exactly what publishing sends.
   */
  const collectBotValues = () => {
    const publishedLanguages: string[] = [];
    const greetings: Record<
      string,
      { greetings: { text: string; label: string }[]; default: number }
    > = {};
    for (const language of languages()) {
      const list = (greetingsByLang()[language] ?? []).filter(
        (greeting) => greeting.text.trim().length > 0,
      );
      if (list.length === 0) continue;
      const defaultId = defaultsByLang()[language] ?? list[0].id;
      publishedLanguages.push(language);
      greetings[language] = {
        greetings: list.map(({ text, label }) => ({ text, label })),
        default: Math.max(
          0,
          list.findIndex((greeting) => greeting.id === defaultId),
        ),
      };
    }
    return { publishedLanguages, greetings };
  };

  const parseCollected = (collected = collectBotValues()) =>
    botFormSchema.safeParse({
      name: name(),
      tagline: tagline(),
      creatorNote: creatorNote(),
      inChatName: inChatName(),
      tags: tags(),
      languages: collected.publishedLanguages,
      visibility: visibility(),
      anonymous: anonymous(),
      nsfw: nsfw(),
      description: description(),
      scenario: scenario(),
      greetings: collected.greetings,
      behavior: behavior(),
      customInstruction: customInstruction(),
      lorebookIds: linkedLorebooks().map((book) => book.id),
    });


  /** Replace the form with the contents of an imported bot file. */
  const applyBotFile = (bot: BotFormValues) => {
    setName(bot.name);
    setTagline(bot.tagline);
    setCreatorNote(bot.creatorNote);
    setInChatName(bot.inChatName);
    setTags(bot.tags);
    setVisibility(bot.visibility);
    setAnonymous(bot.anonymous);
    setNsfw(bot.nsfw);
    setDescription(bot.description);
    setScenario(bot.scenario);
    setBehavior(bot.behavior);
    setCustomInstruction(bot.customInstruction);
    setLinkedLorebooks([]);

    const nextLanguages = [...bot.languages];
    const greetings: Record<string, GreetingDraft[]> = {};
    const defaults: Record<string, string> = {};
    for (const language of nextLanguages) {
      const entry = bot.greetings[language];
      const list = entry.greetings.map((greeting) => ({
        ...createGreetingDraft(),
        text: greeting.text,
        label: greeting.label,
      }));
      greetings[language] = list;
      defaults[language] = list[entry.default]?.id ?? list[0]?.id ?? "";
    }
    setLanguages(nextLanguages);
    setGreetingsByLang(greetings);
    setDefaultsByLang(defaults);
    setActiveLanguage(nextLanguages[0] ?? DEFAULT_LANGUAGE);

    clearAvatar();
    setErrors({});
    setImportError(null);
    setRestored(false);
  };

  const importBot = async (event: Event) => {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    setImportError(null);
    try {
      const { bot } = parseBotFile(await file.text());
      applyBotFile(bot);
    } catch (error) {
      setImportError(
        error instanceof Error ? error.message : "Could not read that file.",
      );
    }
  };

  const submit = async (event: SubmitEvent) => {
    event.preventDefault();

    const collected = collectBotValues();
    if (collected.publishedLanguages.length === 0) {
      setErrors({
        greetings: "Write a greeting in at least one language to publish.",
      });
      return;
    }

    const parsed = parseCollected(collected);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    setSubmitError(null);
    setSubmitting(true);
    let uploadedKey: string | null = null;
    try {
      let avatarUrl: string | null = null;
      const file = avatarFile();
      if (file) {
        setAvatarStatus("uploading");
        const [uploaded] = await uploadFiles("avatar", { files: [file] });
        setAvatarStatus("idle");
        if (!uploaded) throw new Error("Image upload returned no file.");
        avatarUrl = uploaded.ufsUrl;
        uploadedKey = uploaded.key;
      }

      const bot = await createBot({
        ...parsed.data,
        avatarUrl,
        avatarKey: uploadedKey,
      });
      void clearBotDraft().catch(() => undefined);
      void loadTags(true);
      setPublished(true);
      navigate(`/bots/${bot.slug}`, { replace: true });
    } catch (error) {
      // Only clean up when the server actually answered with an error (a
      // network drop could mean the bot was saved, so deleting would break it).
      if (uploadedKey && error instanceof ApiError) {
        void deleteUpload(uploadedKey);
      }
      setSubmitError(
        error instanceof Error ? error.message : "Could not publish.",
      );
    } finally {
      setAvatarStatus("idle");
      setSubmitting(false);
    }
  };

  return (
    <div class="mx-auto max-w-3xl">
      <PageHeader
        title="Create a bot"
        class="flex-row items-center justify-between sm:items-center"
      >
        <input
          ref={setBotFileInput}
          type="file"
          accept=".json,application/json"
          class="sr-only"
          onChange={importBot}
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => botFileInput()?.click()}
        >
          Import file
        </Button>
      </PageHeader>

      <Show when={importError()}>
        {(message) => (
          <p class="text-destructive mb-4 text-sm" role="alert">
            {message()}
          </p>
        )}
      </Show>

      <form onSubmit={submit} class="space-y-6">
        <Show when={restored()}>
          <div class="bg-muted/50 flex items-center justify-between gap-3 rounded-lg border px-4 py-3 text-sm">
            <span class="text-muted-foreground">
              Draft restored from your last visit.
            </span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={resetToBlank}
            >
              Start fresh
            </Button>
          </div>
        </Show>

        <Card>
          <CardHeader>
            <CardTitle class="flex items-center gap-2 text-base">
              <span class="bg-primary/10 text-primary grid size-8 place-items-center rounded-lg">
                <BotIcon class="size-4" />
              </span>
              Info
            </CardTitle>
            <CardDescription>
              Shown on cards and the bot's description page.
            </CardDescription>
          </CardHeader>
          <CardContent class="space-y-5">
            {/* Avatar */}
            <div class="space-y-3">
              <div class="flex items-start gap-4">
                <Show
                  when={avatarPreview()}
                  fallback={
                    <div class="bg-muted text-muted-foreground grid size-20 shrink-0 place-items-center overflow-hidden rounded-lg">
                      <BotIcon class="size-8" />
                    </div>
                  }
                >
                  {(src) => (
                    <button
                      type="button"
                      class="group focus-visible:ring-ring relative size-20 shrink-0 overflow-hidden rounded-lg focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
                      aria-label="View avatar at full size"
                      onClick={() => setAvatarViewerOpen(true)}
                    >
                      <img
                        src={src()}
                        alt="Avatar preview"
                        class="size-full object-cover"
                      />
                      <span class="absolute inset-0 grid place-items-center bg-black/0 text-white opacity-0 transition-opacity group-hover:bg-black/40 group-hover:opacity-100 group-focus-visible:bg-black/40 group-focus-visible:opacity-100">
                        <EyeIcon class="size-5" />
                      </span>
                    </button>
                  )}
                </Show>

                <div class="min-w-0 flex-1 space-y-1 pt-0.5">
                  <p class="text-sm font-medium">Avatar</p>
                  <p class="text-muted-foreground text-xs">
                    PNG, JPG, or WebP up to 10 MB. Cropped to a 512×512 square.
                  </p>
                  <Show when={avatarError()}>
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
                  disabled={avatarStatus() !== "idle"}
                  onClick={() => fileInput()?.click()}
                >
                  <PlusIcon class="size-4" />
                  {avatarPreview() ? "Change image" : "Upload image"}
                </Button>
                <Show when={avatarPreview()}>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={clearAvatar}
                  >
                    Remove
                  </Button>
                </Show>
              </div>

              <input
                ref={setFileInput}
                type="file"
                accept="image/*"
                class="sr-only"
                onChange={pickAvatar}
              />
            </div>

            <div class="grid gap-4 sm:grid-cols-2">
              <LabeledField id="bot-name" label="Name" error={errors().name}>
                <Input
                  id="bot-name"
                  value={name()}
                  aria-invalid={errors().name ? "true" : undefined}
                  onValueChange={(value) => {
                    setName(value);
                    clear("name");
                  }}
                  placeholder="e.g. Lyra Starweaver or My Hero Academia RP"
                />
              </LabeledField>

              <LabeledField
                id="bot-tagline"
                label="Tagline"
                error={errors().tagline}
              >
                <Input
                  id="bot-tagline"
                  value={tagline()}
                  aria-invalid={errors().tagline ? "true" : undefined}
                  onValueChange={(value) => {
                    setTagline(value);
                    clear("tagline");
                  }}
                  placeholder="One line that sells them."
                />
              </LabeledField>
            </div>

            <LabeledField
              id="bot-creator-note"
              label="Creator's note"
              error={errors().creatorNote}
            >
              <Textarea
                id="bot-creator-note"
                value={creatorNote()}
                aria-invalid={errors().creatorNote ? "true" : undefined}
                onInput={(event) => {
                  setCreatorNote(event.currentTarget.value);
                  clear("creatorNote");
                }}
                rows={3}
                placeholder="Anything you want readers to know before they chat."
              />
            </LabeledField>

            <LabeledField
              id="bot-in-chat-name"
              label="In-chat name"
              error={errors().inChatName}
            >
              <Input
                id="bot-in-chat-name"
                value={inChatName()}
                aria-invalid={errors().inChatName ? "true" : undefined}
                onValueChange={(value) => {
                  setInChatName(value);
                  clear("inChatName");
                }}
                placeholder="How the bot signs messages"
              />
            </LabeledField>

            <VisibilitySelect
              id="bot-visibility"
              value={visibility()}
              onChange={setVisibility}
            />

            <TagField
              id="bot-tags"
              name="tags"
              label="Tags"
              value={tags()}
              onValueChange={(next) => {
                setTags(next);
                clear("tags");
              }}
              placeholder="Search or add tags…"
              description="Optional — but bots need at least 3 tags to appear in catalogs."
              error={errors().tags}
            />

            <TagField
              id="bot-languages"
              name="languages"
              label="Languages"
              icon={LanguagesIcon}
              value={languages()}
              onValueChange={syncLanguages}
              suggestions={LANGUAGES}
              preserveCase
              max={10}
              placeholder="Add a language…"
              description="Required. Each language gets its own greetings."
              error={errors().languages}
            />

            <div class="space-y-3">
              <div class="flex items-center justify-between gap-4 rounded-lg border p-3">
                <div class="space-y-0.5">
                  <p class="text-sm font-medium">Anonymous author</p>
                  <p class="text-muted-foreground text-xs">
                    Hide your username on this bot's page.
                  </p>
                </div>
                <Switch
                  aria-label="Anonymous author"
                  checked={anonymous()}
                  onCheckedChange={(checked) => setAnonymous(checked)}
                />
              </div>

              <div class="flex items-center justify-between gap-4 rounded-lg border p-3">
                <div class="space-y-0.5">
                  <p class="text-sm font-medium">NSFW contents</p>
                  <p class="text-muted-foreground text-xs">
                    Mark this bot as intended for mature audiences.
                  </p>
                </div>
                <Switch
                  aria-label="NSFW contents"
                  checked={nsfw()}
                  onCheckedChange={(checked) => setNsfw(checked)}
                />
              </div>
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
              Teach the bot who they are and how they behave in chat.
            </CardDescription>
          </CardHeader>
          <CardContent class="space-y-4">
            <LabeledField
              id="bot-description"
              label="Description"
              hint="Start from a character or world template, then keep only the lines you need. Supports {{user}} and {{char}} macros."
              error={errors().description}
              action={
                <div class="flex items-center gap-2">
                  <TokenHint text={description()} />
                  <Select
                  value={templateId()}
                  onValueChange={(value) => {
                    if (typeof value === "string") applyTemplate(value);
                  }}
                  items={CHARACTER_TEMPLATES.map((template) => ({
                    value: template.id,
                    label: template.label,
                  }))}
                >
                  <SelectTrigger
                    aria-label="Description template"
                    class="w-auto gap-1.5 px-2.5 text-xs"
                  >
                    <SparklesIcon class="text-muted-foreground size-3.5" />
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <For each={CHARACTER_TEMPLATES}>
                      {(template) => (
                        <SelectItem value={template.id} label={template.label}>
                          {template.label}
                        </SelectItem>
                      )}
                    </For>
                  </SelectContent>
                </Select>
                </div>
              }
            >
              <Textarea
                id="bot-description"
                value={description()}
                aria-invalid={errors().description ? "true" : undefined}
                onInput={(event) => {
                  setDescription(event.currentTarget.value);
                  clear("description");
                }}
                rows={14}
              />
            </LabeledField>

            <LabeledField
              id="bot-scenario"
              label="Scenario (optional)"
              hint="Where and when it happens, the situation, and what the user is doing there. Supports {{user}} and {{char}} macros."
              error={errors().scenario}
              action={<TokenHint text={scenario()} />}
            >
              <Textarea
                id="bot-scenario"
                value={scenario()}
                aria-invalid={errors().scenario ? "true" : undefined}
                onInput={(event) => {
                  setScenario(event.currentTarget.value);
                  clear("scenario");
                }}
                rows={4}
                placeholder="Set the scene for the first message…"
              />
            </LabeledField>

            {/* Which language's greetings are on screen. A dropdown, the same control as visibility:
                a strip of tabs grew a second row past three languages and read as filtering. */}
            <Show when={languages().length > 0}>
              <Select
                value={activeLanguage()}
                onValueChange={(value) => {
                  if (value) setActiveLanguage(value);
                }}
                items={languages().map((language) => ({
                  value: language,
                  label: language,
                }))}
              >
                <SelectTrigger
                  id="greeting-language"
                  aria-label="Greeting language"
                  class={cn(
                    "h-10 w-full justify-start gap-2 rounded-lg px-3 font-normal data-[size=default]:h-10",
                    missingGreetingLanguages().length > 0 &&
                      "border-ctp-yellow/60 focus-visible:border-ctp-yellow focus-visible:ring-ctp-yellow/30",
                  )}
                >
                  <span class="text-muted-foreground flex w-28 shrink-0 items-center gap-2">
                    <LanguagesIcon class="size-4 shrink-0" />
                    <span class="truncate">Greetings in</span>
                  </span>
                  <span
                    class="bg-border h-5 w-px shrink-0"
                    aria-hidden="true"
                  />
                  <SelectValue class="min-w-0 truncate" />
                  <Show when={missingGreetingLanguages().length > 0}>
                    <TriangleAlertIcon class="text-ctp-yellow" />
                  </Show>
                </SelectTrigger>
                <SelectContent>
                  <For each={languages()}>
                    {(language) => (
                      <SelectItem value={language} label={language}>
                        <span class="flex min-w-0 flex-1 items-center gap-2">
                          <span class="truncate">{language}</span>
                          <Show when={!hasGreeting(language)}>
                            <span class="text-ctp-yellow flex items-center gap-1 text-xs whitespace-nowrap">
                              <TriangleAlertIcon class="size-3.5" />
                              No greeting
                            </span>
                          </Show>
                        </span>
                      </SelectItem>
                    )}
                  </For>
                </SelectContent>
              </Select>
              <Show when={missingGreetingLanguages().length > 0}>
                <p class="text-ctp-yellow flex items-start gap-1.5 text-xs">
                  <TriangleAlertIcon class="mt-0.5 size-3.5" />
                  <span>{missingGreetingSummary()}</span>
                </p>
              </Show>
            </Show>

            <GreetingList
              value={activeGreetings()}
              defaultId={activeDefaultId()}
              onChange={setActiveGreetings}
              onDefaultChange={setActiveDefault}
              error={errors().greetings}
              onEdit={() => clear("greetings")}
            />
            <p class="text-muted-foreground text-xs">
              Greetings support the same {`{{user}}`} and {`{{char}}`} macros as
              the definitions above.
            </p>

            <LorebookLinkField
              value={linkedLorebooks()}
              onChange={(value) => {
                setLinkedLorebooks(value);
                clear("lorebookIds");
              }}
              error={errors().lorebookIds}
              onEdit={() => clear("lorebookIds")}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle class="flex items-center gap-2 text-base">
              <span class="bg-primary/10 text-primary grid size-8 place-items-center rounded-lg">
                <SettingsIcon class="size-4" />
              </span>
              Advanced settings
            </CardTitle>
            <CardDescription>
              How the bot writes and what it will and won't do. These choices
              build the Behavior &amp; writing style section of the prompt.
            </CardDescription>
          </CardHeader>
          <CardContent class="space-y-5">
            <BehaviorSettingsFields
              value={behavior()}
              onChange={(id, value) =>
                setBehavior((current) => ({ ...current, [id]: value }))
              }
            />
            <FieldError message={errors().behavior} />

            <LabeledField
              id="bot-custom-instruction"
              label="Custom instruction"
              hint="Placed after the chat history as post-history instructions, so the bot follows them last. Supports {{user}} and {{char}} macros."
              error={errors().customInstruction}
              action={<TokenHint text={customInstruction()} />}
            >
              <Textarea
                id="bot-custom-instruction"
                value={customInstruction()}
                aria-invalid={errors().customInstruction ? "true" : undefined}
                onInput={(event) => {
                  setCustomInstruction(event.currentTarget.value);
                  clear("customInstruction");
                }}
                rows={4}
                maxlength={2000}
                placeholder="Add anything else the bot should always remember or never do…"
              />
            </LabeledField>

            <div class="border-t pt-4">
              <Button
                type="button"
                variant="outline"
                aria-expanded={showPrompt() ? "true" : "false"}
                onClick={() => setShowPrompt((value) => !value)}
              >
                <EyeIcon class="size-4" />
                {showPrompt() ? "Hide prompt structure" : "Preview prompt structure"}
              </Button>
              <Show when={showPrompt()}>
                <div class="bg-muted/40 mt-3 max-h-96 overflow-y-auto rounded-lg p-2">
                  <p class="text-muted-foreground px-1 pb-2 text-xs">
                    Each reply is assembled from these sections in order. World
                    Info, persona, and chat history are filled in per session.
                  </p>
                  <PromptSectionsPreview
                    sections={promptPreviewSections()}
                    macros={promptPreviewMacros()}
                  />
                </div>
              </Show>
            </div>
          </CardContent>
        </Card>

        <div class="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button
            type="button"
            variant="ghost"
            class="w-full sm:w-auto"
            onClick={() => navigate("/bots")}
          >
            Cancel
          </Button>
          <Button type="button" variant="outline" class="w-full sm:w-auto">
            Save draft
          </Button>
          <Button
            type="submit"
            class="w-full sm:w-auto"
            disabled={submitting() || avatarStatus() !== "idle"}
          >
            <PlusIcon class="size-4" />
            {submitting()
              ? avatarStatus() === "uploading"
                ? "Uploading…"
                : "Publishing…"
              : "Publish"}
          </Button>
        </div>
        <Show when={submitError()}>
          <p class="text-destructive text-right text-sm" role="alert">
            {submitError()}
          </p>
        </Show>
      </form>

      <ImageCropDialog
        open={cropSource() !== null}
        src={cropSource()}
        title="Crop avatar"
        description="Drag the image to frame it, scroll or pinch to zoom. The square is what readers see."
        onCancel={closeCrop}
        onConfirm={acceptCrop}
      />

      <Dialog open={avatarViewerOpen()} onOpenChange={setAvatarViewerOpen}>
        <DialogContent class="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Avatar</DialogTitle>
          </DialogHeader>
          <Show when={avatarPreview()}>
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
        open={unsavedGuard.open()}
        onOpenChange={(open) => {
          if (!open) unsavedGuard.keepEditing();
        }}
        title="Leave without publishing?"
        description="This bot has unsaved changes and hasn't been published yet. Your draft stays in this browser so you can continue later."
        confirmLabel="Leave anyway"
        cancelLabel="Keep editing"
        onConfirm={() => unsavedGuard.leave()}
      />
    </div>
  );
}

export function CreateLorebookPage() {
  const navigate = useNavigate();
  const { errors, setErrors, clear } = createFormErrors();

  const [avatarFile, setAvatarFile] = createSignal<File | null>(null);
  const [avatarStatus, setAvatarStatus] = createSignal<
    "idle" | "uploading"
  >("idle");
  const [avatarError, setAvatarError] = createSignal<string | null>(null);
  const [fileInput, setFileInput] = createSignal<HTMLInputElement>();
  const [importError, setImportError] = createSignal<string | null>(null);
  const [submitting, setSubmitting] = createSignal(false);
  const [submitError, setSubmitError] = createSignal<string | null>(null);
  const [published, setPublished] = createSignal(false);

  const [name, setName] = createSignal("");
  const [summary, setSummary] = createSignal("");
  const [creatorNote, setCreatorNote] = createSignal("");
  const [tags, setTags] = createSignal<string[]>([]);
  const [languages, setLanguages] = createSignal<string[]>([DEFAULT_LANGUAGE]);
  const [visibility, setVisibility] = createSignal<Visibility>("public");
  const [anonymous, setAnonymous] = createSignal(false);
  const [nsfw, setNsfw] = createSignal(false);
  const [entries, setEntries] = createSignal<LorebookEntryDraft[]>([
    createEntryDraft(),
  ]);
  const [settings, setSettings] = createSignal<LorebookSettings>({
    ...DEFAULT_LOREBOOK_SETTINGS,
  });

  const splitList = (raw: string) =>
    raw
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
  const joinList = (items: string[]) => items.join(", ");

  const collectLorebookValues = (): LorebookFormValues => ({
    name: name(),
    summary: summary(),
    creatorNote: creatorNote(),
    tags: tags(),
    languages: languages(),
    visibility: visibility(),
    anonymous: anonymous(),
    nsfw: nsfw(),
    settings: settings(),
    entries: entries().map((entry) => ({
      title: entry.title,
      keywords: splitList(entry.keywords),
      secondaryKeywords: splitList(entry.secondaryKeywords),
      content: entry.content,
      enabled: entry.enabled,
      insertionOrder: entry.insertionOrder,
      caseSensitive: entry.caseSensitive,
      priority: entry.priority,
      selective: entry.selective,
      selectiveLogic: entry.selectiveLogic,
      constant: entry.constant,
      probability: entry.probability,
    })),
  });

  const parseCollected = () => lorebookFormSchema.safeParse(collectLorebookValues());

  // --- Draft persistence (IndexedDB) -------------------------------------- //
  const [restored, setRestored] = createSignal(false);
  let hydrated = false;
  let saveTimer: ReturnType<typeof setTimeout> | undefined;

  const draftSnapshot = createMemo(() => ({
    fields: {
      name: name(),
      summary: summary(),
      creatorNote: creatorNote(),
      tags: tags(),
      languages: languages(),
      visibility: visibility(),
      anonymous: anonymous(),
      nsfw: nsfw(),
      settings: settings(),
      entries: entries().map((entry) => ({ ...entry })),
    } satisfies LorebookDraftFields,
    avatar: avatarFile(),
  }));

  const draftIsMeaningful = (
    fields: LorebookDraftFields,
    avatar: File | null,
  ) =>
    Boolean(avatar) ||
    fields.name.trim().length > 0 ||
    fields.summary.trim().length > 0 ||
    fields.creatorNote.trim().length > 0 ||
    fields.tags.length > 0 ||
    fields.entries.some(
      (entry) =>
        (entry.title ?? "").trim() ||
        (entry.content ?? "").trim() ||
        (entry.keywords ?? "").trim() ||
        (entry.secondaryKeywords ?? "").trim(),
    );

  const unsavedGuard = useUnsavedChangesGuard(
    () =>
      !published() &&
      draftIsMeaningful(draftSnapshot().fields, draftSnapshot().avatar),
  );

  onSettled(() => {
    void (async () => {
      try {
        const draft = await loadLorebookDraft();
        if (draft && draftIsMeaningful(draft.fields, draft.avatar)) {
          const f = draft.fields;
          setName(f.name);
          setSummary(f.summary);
          setCreatorNote(f.creatorNote);
          setTags(f.tags);
          setLanguages(f.languages.length ? f.languages : [DEFAULT_LANGUAGE]);
          setVisibility(f.visibility);
          setAnonymous(f.anonymous);
          setNsfw(f.nsfw);
          setSettings(f.settings ?? { ...DEFAULT_LOREBOOK_SETTINGS });
          setEntries(
            f.entries.length
              ? f.entries.map((entry) => ({ ...createEntryDraft(), ...entry }))
              : [createEntryDraft()],
          );
          if (draft.avatar) setAvatarFile(draft.avatar);
          setRestored(true);
        }
      } catch {
        // Drafts are best-effort; ignore storage failures.
      } finally {
        hydrated = true;
      }
    })();
  });

  createEffect(
    () => draftSnapshot(),
    (snapshot) => {
      if (!hydrated) return;
      if (saveTimer) clearTimeout(saveTimer);
      saveTimer = setTimeout(() => {
        if (draftIsMeaningful(snapshot.fields, snapshot.avatar)) {
          void saveLorebookDraft(snapshot).catch(() => undefined);
        } else {
          void clearLorebookDraft().catch(() => undefined);
        }
      }, 600);
    },
  );

  onSettled(() => () => {
    if (saveTimer) clearTimeout(saveTimer);
  });

  const resetToBlank = () => {
    setName("");
    setSummary("");
    setCreatorNote("");
    setTags([]);
    setLanguages([DEFAULT_LANGUAGE]);
    setVisibility("public");
    setAnonymous(false);
    setNsfw(false);
    setSettings({ ...DEFAULT_LOREBOOK_SETTINGS });
    setEntries([createEntryDraft()]);
    setAvatarFile(null);
    setAvatarError(null);
    setRestored(false);
    setPublished(false);
    void clearLorebookDraft().catch(() => undefined);
  };


  /** Replace the form with the contents of an imported lorebook file. */
  const applyLorebookFile = (book: LorebookFormValues) => {
    setName(book.name);
    setSummary(book.summary);
    setCreatorNote(book.creatorNote);
    setTags(book.tags);
    setLanguages(book.languages.length ? book.languages : [DEFAULT_LANGUAGE]);
    setVisibility(book.visibility);
    setAnonymous(book.anonymous);
    setNsfw(book.nsfw);
    setSettings({ ...book.settings });
    setEntries(
      book.entries.length
        ? book.entries.map((entry) => {
            const { keywords, secondaryKeywords, ...rest } = entry;
            return {
              ...createEntryDraft(),
              ...rest,
              keywords: joinList(keywords),
              secondaryKeywords: joinList(secondaryKeywords),
            };
          })
        : [createEntryDraft()],
    );
    setAvatarFile(null);
    setAvatarError(null);
    setErrors({});
    setImportError(null);
    setRestored(false);
  };

  const importLorebook = async (event: Event) => {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    setImportError(null);
    try {
      const { lorebook } = parseLorebookFile(await file.text());
      applyLorebookFile(lorebook);
    } catch (error) {
      setImportError(
        error instanceof Error ? error.message : "Could not read that file.",
      );
    }
  };

  const submit = async (event: SubmitEvent) => {
    event.preventDefault();

    const parsed = parseCollected();
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    setSubmitError(null);
    setSubmitting(true);
    let uploadedKey: string | null = null;
    try {
      let avatarUrl: string | null = null;
      const file = avatarFile();
      if (file) {
        setAvatarStatus("uploading");
        const [uploaded] = await uploadFiles("avatar", { files: [file] });
        setAvatarStatus("idle");
        if (!uploaded) throw new Error("Image upload returned no file.");
        avatarUrl = uploaded.ufsUrl;
        uploadedKey = uploaded.key;
      }

      const lorebook = await createLorebook({
        ...parsed.data,
        avatarUrl,
        avatarKey: uploadedKey,
      });
      void clearLorebookDraft().catch(() => undefined);
      void loadTags(true);
      setPublished(true);
      navigate(`/lorebooks/${lorebook.slug}`, { replace: true });
    } catch (error) {
      if (uploadedKey && error instanceof ApiError) {
        void deleteUpload(uploadedKey);
      }
      setSubmitError(
        error instanceof Error ? error.message : "Could not publish.",
      );
    } finally {
      setAvatarStatus("idle");
      setSubmitting(false);
    }
  };

  return (
    <div class="mx-auto max-w-3xl">
      <PageHeader
        title="Create a lorebook"
        class="flex-row items-center justify-between sm:items-center"
      >
        <input
          ref={setFileInput}
          type="file"
          accept=".json,application/json"
          class="sr-only"
          onChange={importLorebook}
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => fileInput()?.click()}
        >
          Import file
        </Button>
      </PageHeader>

      <Show when={importError()}>
        {(message) => (
          <p class="text-destructive mb-4 text-sm" role="alert">
            {message()}
          </p>
        )}
      </Show>

      <form onSubmit={submit} class="space-y-6">
        <Show when={restored()}>
          <div class="bg-muted/50 flex items-center justify-between gap-3 rounded-lg border px-4 py-3 text-sm">
            <span class="text-muted-foreground">
              Draft restored from your last visit.
            </span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={resetToBlank}
            >
              Start fresh
            </Button>
          </div>
        </Show>

        <Card>
          <CardHeader>
            <CardTitle class="flex items-center gap-2 text-base">
              <span class="bg-primary/10 text-primary grid size-8 place-items-center rounded-lg">
                <BookIcon class="size-4" />
              </span>
              Info
            </CardTitle>
            <CardDescription>
              Shown on cards and the lorebook's description page.
            </CardDescription>
          </CardHeader>
          <CardContent class="space-y-5">
            <AvatarField
              file={avatarFile()}
              onFileChange={setAvatarFile}
              disabled={avatarStatus() !== "idle"}
              error={avatarError()}
              onError={setAvatarError}
              icon={BookIcon}
            />

            <div class="grid gap-4 sm:grid-cols-2">
              <LabeledField id="lorebook-name" label="Name" error={errors().name}>
                <Input
                  id="lorebook-name"
                  value={name()}
                  aria-invalid={errors().name ? "true" : undefined}
                  onValueChange={(value) => {
                    setName(value);
                    clear("name");
                  }}
                  placeholder="e.g. Aetheria Atlas"
                />
              </LabeledField>

              <LabeledField
                id="lorebook-tagline"
                label="Tagline"
                error={errors().summary}
              >
                <Input
                  id="lorebook-tagline"
                  value={summary()}
                  aria-invalid={errors().summary ? "true" : undefined}
                  onValueChange={(value) => {
                    setSummary(value);
                    clear("summary");
                  }}
                  placeholder="One line that sells it."
                />
              </LabeledField>
            </div>

            <LabeledField
              id="lorebook-creator-note"
              label="Creator's note"
              error={errors().creatorNote}
            >
              <Textarea
                id="lorebook-creator-note"
                value={creatorNote()}
                aria-invalid={errors().creatorNote ? "true" : undefined}
                onInput={(event) => {
                  setCreatorNote(event.currentTarget.value);
                  clear("creatorNote");
                }}
                rows={3}
                placeholder="Anything you want readers to know before they use it."
              />
            </LabeledField>

            <VisibilitySelect
              id="lorebook-visibility"
              value={visibility()}
              onChange={setVisibility}
            />

            <TagField
              id="lorebook-tags"
              name="tags"
              label="Tags"
              value={tags()}
              onValueChange={(next) => {
                setTags(next);
                clear("tags");
              }}
              placeholder="Search or add tags…"
              description="Optional — but lorebooks need at least 3 tags to appear in catalogs."
              error={errors().tags}
            />

            <TagField
              id="lorebook-languages"
              name="languages"
              label="Languages"
              icon={LanguagesIcon}
              value={languages()}
              onValueChange={(next) => {
                setLanguages(next);
                clear("languages");
              }}
              suggestions={LANGUAGES}
              preserveCase
              max={10}
              placeholder="Add a language…"
              description="Required. The languages this lorebook is written in."
              error={errors().languages}
            />

            <div class="space-y-3">
              <div class="flex items-center justify-between gap-4 rounded-lg border p-3">
                <div class="space-y-0.5">
                  <p class="text-sm font-medium">Anonymous author</p>
                  <p class="text-muted-foreground text-xs">
                    Hide your username on this lorebook's page.
                  </p>
                </div>
                <Switch
                  aria-label="Anonymous author"
                  checked={anonymous()}
                  onCheckedChange={(checked) => setAnonymous(checked)}
                />
              </div>

              <div class="flex items-center justify-between gap-4 rounded-lg border p-3">
                <div class="space-y-0.5">
                  <p class="text-sm font-medium">NSFW contents</p>
                  <p class="text-muted-foreground text-xs">
                    Mark this lorebook as intended for mature audiences.
                  </p>
                </div>
                <Switch
                  aria-label="NSFW contents"
                  checked={nsfw()}
                  onCheckedChange={(checked) => setNsfw(checked)}
                />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle class="flex items-center gap-2 text-base">
              <span class="bg-primary/10 text-primary grid size-8 place-items-center rounded-lg">
                <BookIcon class="size-4" />
              </span>
              Entries
            </CardTitle>
            <CardDescription>
              The people, places, and rules that keep this world consistent.
              Matched entries are added to the bot's prompt as the World Info
              section, ordered by insertion order.
            </CardDescription>
          </CardHeader>
          <CardContent class="space-y-5">
            <div class="grid gap-4 sm:grid-cols-2">
              <LabeledField
                id="lorebook-scan-depth"
                label="Scan depth"
                hint="How many recent messages are scanned for entry keywords when building the World Info section."
              >
                <Input
                  id="lorebook-scan-depth"
                  type="number"
                  min={0}
                  max={100}
                  value={String(settings().scanDepth)}
                  onInput={(event) =>
                    setSettings((current) => ({
                      ...current,
                      scanDepth: Math.min(
                        100,
                        Math.max(0, Number.parseInt(event.currentTarget.value, 10) || 0),
                      ),
                    }))
                  }
                />
              </LabeledField>

              <LabeledField
                id="lorebook-token-budget"
                label="Token budget"
                hint="Maximum tokens this lorebook may contribute to the World Info section; higher-priority entries are kept first."
              >
                <Input
                  id="lorebook-token-budget"
                  type="number"
                  min={1}
                  max={100000}
                  value={String(settings().tokenBudget)}
                  onInput={(event) =>
                    setSettings((current) => ({
                      ...current,
                      tokenBudget: Math.min(
                        100000,
                        Math.max(
                          1,
                          Number.parseInt(event.currentTarget.value, 10) || 1,
                        ),
                      ),
                    }))
                  }
                />
              </LabeledField>
            </div>

            <div class="flex items-center justify-between gap-4 rounded-lg border p-3">
              <div class="space-y-0.5">
                <p class="text-sm font-medium">Recursive scanning</p>
                <p class="text-muted-foreground text-xs">
                  Let inserted entries trigger more entries by matching their
                  keywords too.
                </p>
              </div>
              <Switch
                aria-label="Recursive scanning"
                checked={settings().recursive}
                onCheckedChange={(checked) =>
                  setSettings((current) => ({ ...current, recursive: checked }))
                }
              />
            </div>

            <EntryList
              value={entries()}
              onChange={setEntries}
              error={errors().entries}
              onEdit={() => clear("entries")}
            />
          </CardContent>
        </Card>

        <div class="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button
            type="button"
            variant="ghost"
            class="w-full sm:w-auto"
            onClick={() => navigate("/lorebooks")}
          >
            Cancel
          </Button>
          <Button type="button" variant="outline" class="w-full sm:w-auto">
            Save draft
          </Button>
          <Button
            type="submit"
            class="w-full sm:w-auto"
            disabled={submitting() || avatarStatus() !== "idle"}
          >
            <PlusIcon class="size-4" />
            {submitting()
              ? avatarStatus() === "uploading"
                ? "Uploading…"
                : "Publishing…"
              : "Publish"}
          </Button>
        </div>
        <Show when={submitError()}>
          <p class="text-destructive text-right text-sm" role="alert">
            {submitError()}
          </p>
        </Show>
      </form>

      <ConfirmDialog
        open={unsavedGuard.open()}
        onOpenChange={(open) => {
          if (!open) unsavedGuard.keepEditing();
        }}
        title="Leave without publishing?"
        description="This lorebook has unsaved changes and hasn't been published yet. Your draft stays in this browser so you can continue later."
        confirmLabel="Leave anyway"
        cancelLabel="Keep editing"
        onConfirm={() => unsavedGuard.leave()}
      />
    </div>
  );
}
