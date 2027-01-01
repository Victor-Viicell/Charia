import { useNavigate, useParams } from "@solidjs/router";
import { For, Loading, Show, createEffect, createMemo, createSignal, onSettled } from "solid-js";

import { AvatarField } from "~/components/avatar-field";
import { AdminGate } from "~/components/admin-gate";
import { BehaviorSettingsFields } from "~/components/behavior-settings";
import { ConfirmDialog } from "~/components/confirm-dialog";
import { EntryList, createEntryDraft, type LorebookEntryDraft } from "~/components/entry-list";
import { FieldError, LabeledField } from "~/components/form-field";
import { PromptSectionsPreview } from "~/components/prompt-sections-preview";
import { SuggestionChips } from "~/components/suggestion-chips";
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
  PlusIcon,
  SettingsIcon,
  SlidersIcon,
  TrashIcon,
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
  DEFAULT_TEMPLATE_ID,
  DESCRIPTION_SUGGESTIONS,
  SIMPLE_TEMPLATE,
} from "~/lib/character-templates";
import { createFormErrors } from "~/lib/forms";
import { importBotFromFile } from "~/lib/bot-file";
import { parseLorebookFile } from "~/lib/lorebook-file";
import { deleteAdminBot, deleteAdminLorebook } from "~/lib/admin-api";
import {
  ApiError,
  createBot,
  createLorebook,
  deleteUpload,
  fetchBot,
  fetchLorebook,
  updateBot,
  updateLorebook,
  type BotRecord,
  type LorebookRecord,
} from "~/lib/content";
import { NotFoundPanel } from "~/pages/not-found";
import { isUploadableImage } from "~/lib/image";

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
  const languages = [fields.languages?.[0] ?? DEFAULT_LANGUAGE];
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
      fields.postHistoryInstruction?.trim() ||
      fields.description.trim() !== SIMPLE_TEMPLATE.trim() ||
      Boolean(fields.lorebooks?.length || fields.lorebook) ||
      greetingsHaveText(fields.greetings),
  );
}

function initialGreetingsFromBot(bot: BotRecord): {
  languages: string[];
  greetings: Record<string, GreetingDraft[]>;
  defaults: Record<string, string>;
} {
  const recordGreetings = bot.greetings ?? {};
  const withGreetings = Object.keys(recordGreetings).filter(
    (language) => (recordGreetings[language]?.greetings?.length ?? 0) > 0,
  );
  const languages =
    withGreetings.length > 0
      ? withGreetings
      : bot.languages?.length
        ? bot.languages
        : [DEFAULT_LANGUAGE];
  const greetings: Record<string, GreetingDraft[]> = {};
  const defaults: Record<string, string> = {};
  for (const language of languages) {
    const entry = recordGreetings[language];
    const list = (entry?.greetings ?? []).map((greeting) => ({
      ...createGreetingDraft(),
      text: greeting.text ?? "",
      label: greeting.label ?? "",
    }));
    if (list.length === 0) list.push(createGreetingDraft());
    greetings[language] = list;
    defaults[language] = list[entry?.default ?? 0]?.id ?? list[0]?.id ?? "";
  }
  return { languages, greetings, defaults };
}

/** Full bot creation/edit form: Info (card-facing) + Definition (behaviour). */
function BotForm(props: { editing?: BotRecord; admin?: boolean }) {
  const editingBot = props.editing ?? null;
  const navigate = useNavigate();
  const { errors, setErrors, clear } = createFormErrors();

  const [avatarPreview, setAvatarPreview] = createSignal<string | null>(
    editingBot?.avatarUrl ?? null,
  );
  const [avatarCleared, setAvatarCleared] = createSignal(false);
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
  const [adminDeleteOpen, setAdminDeleteOpen] = createSignal(false);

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

  const initialBotGreetings = editingBot
    ? initialGreetingsFromBot(editingBot)
    : null;
  const [name, setName] = createSignal(editingBot?.name ?? "");
  const [tagline, setTagline] = createSignal(editingBot?.tagline ?? "");
  const [creatorNote, setCreatorNote] = createSignal(
    editingBot?.creatorNote ?? "",
  );
  const [inChatName, setInChatName] = createSignal(
    editingBot?.inChatName ?? "",
  );
  const [tags, setTags] = createSignal<string[]>(editingBot?.tags ?? []);
  const [visibility, setVisibility] = createSignal<Visibility>(
    (editingBot?.visibility as Visibility | undefined) ?? "public",
  );
  const [anonymous, setAnonymous] = createSignal(
    Boolean(editingBot?.anonymous),
  );
  const [nsfw, setNsfw] = createSignal(Boolean(editingBot?.nsfw));

  const [description, setDescription] = createSignal(
    editingBot?.description ?? SIMPLE_TEMPLATE,
  );
  const [templateId, setTemplateId] = createSignal(DEFAULT_TEMPLATE_ID);
  const [scenario, setScenario] = createSignal(editingBot?.scenario ?? "");

  const appendDescriptionSuggestion = (suggestion: string) => {
    const current = description();
    const next =
      current.trim().length > 0
        ? `${current.trimEnd()}\n\n${suggestion}`
        : suggestion;
    setDescription(next);
    clear("description");
  };
  /** Hide sections already present in the description; they return if removed. */
  const remainingDescriptionSuggestions = createMemo(() => {
    const text = description().toLowerCase();
    return DESCRIPTION_SUGGESTIONS.filter(
      (suggestion) => !text.includes(`## ${suggestion.label.toLowerCase()}`),
    );
  });
  const initialGreeting = createGreetingDraft();
  const [languages, setLanguages] = createSignal<string[]>(
    initialBotGreetings?.languages ?? [DEFAULT_LANGUAGE],
  );
  const [activeLanguage, setActiveLanguage] = createSignal(
    initialBotGreetings?.languages[0] ?? DEFAULT_LANGUAGE,
  );
  const [greetingsByLang, setGreetingsByLang] = createSignal<
    Record<string, GreetingDraft[]>
  >(
    initialBotGreetings?.greetings ?? { [DEFAULT_LANGUAGE]: [initialGreeting] },
  );
  const [defaultsByLang, setDefaultsByLang] = createSignal<
    Record<string, string>
  >(
    initialBotGreetings?.defaults ??
      { [DEFAULT_LANGUAGE]: initialGreeting.id },
  );
  const [linkedLorebooks, setLinkedLorebooks] = createSignal<LinkedLorebook[]>(
    (editingBot?.linkedLorebooks ?? []).map((book) => ({
      id: book.id,
      slug: book.slug,
      name: book.name,
      avatarUrl: book.avatarUrl ?? null,
      entryCount: book.entryCount,
      nsfw: book.nsfw,
    })),
  );

  const activeGreetings = () => greetingsByLang()[activeLanguage()] ?? [];
  const activeDefaultId = () =>
    defaultsByLang()[activeLanguage()] ?? activeGreetings()[0]?.id ?? "";

  const setActiveGreetings = (next: GreetingDraft[]) =>
    setGreetingsByLang((prev) => ({ ...prev, [activeLanguage()]: next }));
  const setActiveDefault = (id: string) =>
    setDefaultsByLang((prev) => ({ ...prev, [activeLanguage()]: id }));

  /** Keep the default language and its greeting drafts in sync. */
  const syncLanguages = (next: string[]) => {
    const greetings = { ...greetingsByLang() };
    const defaults = { ...defaultsByLang() };
    const previous = languages()[0];
    const target = next[0];
    if (
      previous &&
      target &&
      previous !== target &&
      !greetings[target] &&
      greetings[previous]
    ) {
      greetings[target] = greetings[previous].map((greeting) => ({
        ...greeting,
      }));
      defaults[target] = defaults[previous] ?? greetings[target][0]?.id ?? "";
    }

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
    ...((editingBot?.behavior ?? {}) as Partial<BehaviorSettings>),
  });
  const [customInstruction, setCustomInstruction] = createSignal(
    editingBot?.customInstruction ?? "",
  );
  const [postHistoryInstruction, setPostHistoryInstruction] = createSignal(
    editingBot?.postHistoryInstruction ?? "",
  );
  const [showPrompt, setShowPrompt] = createSignal(false);

  const promptPreviewSections = createMemo(() =>
    buildPromptSections({
      speaker: inChatName().trim() || name().trim() || "Assistant",
      description: description(),
      scenario: scenario(),
      behavior: behavior(),
      customInstruction: customInstruction(),
      postHistoryInstruction: postHistoryInstruction(),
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
    setAvatarCleared(false);
    setAvatarFile(file);
    setAvatarLocalPreview(file);
  };

  const clearAvatar = () => {
    setAvatarFile(null);
    setAvatarLocalPreview(null);
    setAvatarError(null);
    if (editingBot?.avatarUrl) setAvatarCleared(true);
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
      postHistoryInstruction: postHistoryInstruction(),
      lorebooks: linkedLorebooks(),
    } satisfies BotDraftFields,
    avatar: avatarFile(),
  }));

  const unsavedGuard = useUnsavedChangesGuard(
    () =>
      !published() &&
      !editingBot &&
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
    setPostHistoryInstruction("");
    setLinkedLorebooks([]);
    clearAvatar();
    setRestored(false);
    setPublished(false);
    void clearBotDraft().catch(() => undefined);
  };

  onSettled(() => {
    if (editingBot) {
      hydrated = true;
      return;
    }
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
          setPostHistoryInstruction(f.postHistoryInstruction ?? "");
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
      if (!hydrated || editingBot) return;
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
      postHistoryInstruction: postHistoryInstruction(),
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
    setPostHistoryInstruction(bot.postHistoryInstruction);
    setLinkedLorebooks([]);

    const nextLanguages = [bot.languages[0] ?? DEFAULT_LANGUAGE];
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
      const { bot } = await importBotFromFile(file);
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
      setErrors({ greetings: "Write a greeting to publish." });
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

      const bot = editingBot
        ? await updateBot(editingBot.slug, {
            ...parsed.data,
            ...(uploadedKey
              ? { avatarUrl, avatarKey: uploadedKey }
              : avatarCleared()
                ? { avatarUrl: null, avatarKey: null }
                : {}),
          })
        : await createBot({
            ...parsed.data,
            avatarUrl,
            avatarKey: uploadedKey,
          });
      if (!editingBot) void clearBotDraft().catch(() => undefined);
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
        error instanceof Error
          ? error.message
          : editingBot
            ? "Could not save."
            : "Could not publish.",
      );
    } finally {
      setAvatarStatus("idle");
      setSubmitting(false);
    }
  };

  return (
    <div class="mx-auto max-w-3xl">
      <PageHeader
        title={
          editingBot
            ? props.admin
              ? "Manage bot"
              : "Edit bot"
            : "Create a bot"
        }
        class="flex-row items-center justify-between sm:items-center"
      >
        <input
          ref={setBotFileInput}
          type="file"
          accept=".json,.png,application/json,image/png"
          class="sr-only"
          onChange={importBot}
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          title="Import a Charia bot file or a SillyTavern V2 character card (JSON or PNG)"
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
              hint="Markdown, HTML, and scoped <style> CSS are supported. Use theme variables like var(--ctp-mauve) for colors."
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

            <LabeledField
              id="bot-language"
              label="Default language"
              hint="Write your bot in one language first. You can add translations later from the bot's page."
              error={errors().languages}
            >
              <Select
                value={languages()[0] ?? DEFAULT_LANGUAGE}
                onValueChange={(value) => {
                  if (!value) return;
                  syncLanguages([value]);
                  clear("languages");
                }}
                items={LANGUAGES.map((language) => ({
                  value: language,
                  label: language,
                }))}
              >
                <SelectTrigger id="bot-language" class="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <For each={LANGUAGES}>
                    {(language) => (
                      <SelectItem value={language} label={language}>
                        {language}
                      </SelectItem>
                    )}
                  </For>
                </SelectContent>
              </Select>
            </LabeledField>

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
              Teach the bot who they are and how they behave in chat. Definition
              fields and greetings support Markdown, HTML, and scoped {"<style>"}{" "}
              CSS on the detail page.
            </CardDescription>
          </CardHeader>
          <CardContent class="space-y-4">
            <LabeledField
              id="bot-description"
              label="Description"
              hint="Pick a suggestion below to start, then keep only the lines you need. Supports {{user}} and {{char}} macros."
              error={errors().description}
              action={<TokenHint text={description()} />}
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
              <Show when={remainingDescriptionSuggestions().length > 0}>
                <SuggestionChips
                  class="mt-2"
                  ariaLabel="Description suggestions"
                  suggestions={remainingDescriptionSuggestions().map(
                    (suggestion) => ({
                      label: suggestion.label,
                      onSelect: () => appendDescriptionSuggestion(suggestion.text),
                    }),
                  )}
                />
              </Show>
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
              These sliders shape the bot's system prompt. Each starts at None
              (no instruction). Custom instruction is appended to the system
              prompt, and post-history instruction is placed after the chat
              history.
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
              hint="Appended to the system prompt after the behavior settings. Supports {{user}} and {{char}} macros."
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
                maxlength={6000}
                placeholder="Add anything else the system prompt should remember or never do…"
              />
            </LabeledField>

            <LabeledField
              id="bot-post-history-instruction"
              label="Post-history instruction"
              hint="Placed after the chat history so the bot follows it last. Supports {{user}} and {{char}} macros."
              error={errors().postHistoryInstruction}
              action={<TokenHint text={postHistoryInstruction()} />}
            >
              <Textarea
                id="bot-post-history-instruction"
                value={postHistoryInstruction()}
                aria-invalid={errors().postHistoryInstruction ? "true" : undefined}
                onInput={(event) => {
                  setPostHistoryInstruction(event.currentTarget.value);
                  clear("postHistoryInstruction");
                }}
                rows={4}
                maxlength={4000}
                placeholder="Add anything the bot should remember after the chat history…"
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
            onClick={() =>
              navigate(editingBot ? `/bots/${editingBot.slug}` : "/bots")
            }
          >
            Cancel
          </Button>
          <Show when={!editingBot}>
            <Button type="button" variant="outline" class="w-full sm:w-auto">
              Save draft
            </Button>
          </Show>
          <Button
            type="submit"
            class="w-full sm:w-auto"
            disabled={submitting() || avatarStatus() !== "idle"}
          >
            <PlusIcon class="size-4" />
            {submitting()
              ? avatarStatus() === "uploading"
                ? "Uploading…"
                : editingBot
                  ? "Saving…"
                  : "Publishing…"
              : editingBot
                ? "Save changes"
                : "Publish"}
          </Button>
        </div>
        <Show when={submitError()}>
          <p class="text-destructive text-right text-sm" role="alert">
            {submitError()}
          </p>
        </Show>
      </form>

      <Show when={props.admin && editingBot}>
        <Card class="border-destructive/40 mt-6">
          <CardHeader>
            <CardTitle>Danger zone</CardTitle>
            <CardDescription>
              Permanently delete this bot and its avatar upload. This cannot be
              undone.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button
              type="button"
              variant="destructive"
              onClick={() => setAdminDeleteOpen(true)}
            >
              <TrashIcon class="size-4" />
              Delete bot
            </Button>
          </CardContent>
        </Card>
      </Show>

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

      <ConfirmDialog
        open={adminDeleteOpen()}
        onOpenChange={setAdminDeleteOpen}
        title="Delete bot"
        description="This permanently deletes the bot and its avatar. Existing chats keep their snapshot. This cannot be undone."
        confirmLabel="Delete bot"
        busyLabel="Deleting…"
        onConfirm={async () => {
          if (!editingBot) return;
          await deleteAdminBot(editingBot.slug);
          navigate("/bots", { replace: true });
        }}
      />
    </div>
  );
}

export function CreateBotPage() {
  return <BotForm />;
}

export function EditBotPage() {
  const params = useParams();
  const data = createMemo(async () => {
    try {
      return await fetchBot(params.bot_id ?? "");
    } catch {
      return null;
    }
  });
  return (
    <Loading
      fallback={
        <p class="text-muted-foreground py-12 text-center text-sm">
          Loading…
        </p>
      }
    >
      <Show
        when={data()}
        fallback={
          <NotFoundPanel
            title="Bot not found"
            description="We couldn't find that bot. It may have been renamed or removed."
            backHref="/my_bots"
            backLabel="Back to My Bots"
          />
        }
      >
        {(bot) => <BotForm editing={bot()} />}
      </Show>
    </Loading>
  );
}

function initialEntriesFromLorebook(book: LorebookRecord): LorebookEntryDraft[] {
  return book.entries?.length
    ? book.entries.map((entry) => {
        const { keywords, secondaryKeywords, ...rest } = entry;
        return {
          ...createEntryDraft(),
          ...rest,
          keywords: (keywords ?? []).join(", "),
          secondaryKeywords: (secondaryKeywords ?? []).join(", "),
        };
      })
    : [createEntryDraft()];
}

/** Full lorebook creation/edit form. */
function LorebookForm(props: { editing?: LorebookRecord; admin?: boolean }) {
  const editingBook = props.editing ?? null;
  const navigate = useNavigate();
  const { errors, setErrors, clear } = createFormErrors();

  const [avatarFile, setAvatarFile] = createSignal<File | null>(null);
  const [avatarCleared, setAvatarCleared] = createSignal(false);
  const [avatarStatus, setAvatarStatus] = createSignal<
    "idle" | "uploading"
  >("idle");
  const [avatarError, setAvatarError] = createSignal<string | null>(null);
  const [fileInput, setFileInput] = createSignal<HTMLInputElement>();
  const [importError, setImportError] = createSignal<string | null>(null);
  const [submitting, setSubmitting] = createSignal(false);
  const [submitError, setSubmitError] = createSignal<string | null>(null);
  const [published, setPublished] = createSignal(false);
  const [adminDeleteOpen, setAdminDeleteOpen] = createSignal(false);

  const [name, setName] = createSignal(editingBook?.name ?? "");
  const [summary, setSummary] = createSignal(editingBook?.summary ?? "");
  const [creatorNote, setCreatorNote] = createSignal(
    editingBook?.creatorNote ?? "",
  );
  const [tags, setTags] = createSignal<string[]>(editingBook?.tags ?? []);
  const [languages, setLanguages] = createSignal<string[]>(
    editingBook?.languages?.length
      ? [editingBook.languages[0] ?? DEFAULT_LANGUAGE]
      : [DEFAULT_LANGUAGE],
  );
  const [visibility, setVisibility] = createSignal<Visibility>(
    (editingBook?.visibility as Visibility | undefined) ?? "public",
  );
  const [anonymous, setAnonymous] = createSignal(
    Boolean(editingBook?.anonymous),
  );
  const [nsfw, setNsfw] = createSignal(Boolean(editingBook?.nsfw));
  const [entries, setEntries] = createSignal<LorebookEntryDraft[]>(
    editingBook ? initialEntriesFromLorebook(editingBook) : [createEntryDraft()],
  );
  const [settings, setSettings] = createSignal<LorebookSettings>(
    editingBook?.settings
      ? { ...DEFAULT_LOREBOOK_SETTINGS, ...editingBook.settings }
      : { ...DEFAULT_LOREBOOK_SETTINGS },
  );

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
    languages: [languages()[0] ?? DEFAULT_LANGUAGE],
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
      !editingBook &&
      draftIsMeaningful(draftSnapshot().fields, draftSnapshot().avatar),
  );

  onSettled(() => {
    if (editingBook) {
      hydrated = true;
      return;
    }
    void (async () => {
      try {
        const draft = await loadLorebookDraft();
        if (draft && draftIsMeaningful(draft.fields, draft.avatar)) {
          const f = draft.fields;
          setName(f.name);
          setSummary(f.summary);
          setCreatorNote(f.creatorNote);
          setTags(f.tags);
          setLanguages([f.languages[0] ?? DEFAULT_LANGUAGE]);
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
      if (!hydrated || editingBook) return;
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
    setLanguages([book.languages[0] ?? DEFAULT_LANGUAGE]);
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
    setAvatarCleared(false);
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

      const lorebook = editingBook
        ? await updateLorebook(editingBook.slug, {
            ...parsed.data,
            ...(uploadedKey
              ? { avatarUrl, avatarKey: uploadedKey }
              : avatarCleared()
                ? { avatarUrl: null, avatarKey: null }
                : {}),
          })
        : await createLorebook({
            ...parsed.data,
            avatarUrl,
            avatarKey: uploadedKey,
          });
      if (!editingBook) void clearLorebookDraft().catch(() => undefined);
      void loadTags(true);
      setPublished(true);
      navigate(`/lorebooks/${lorebook.slug}`, { replace: true });
    } catch (error) {
      if (uploadedKey && error instanceof ApiError) {
        void deleteUpload(uploadedKey);
      }
      setSubmitError(
        error instanceof Error
          ? error.message
          : editingBook
            ? "Could not save."
            : "Could not publish.",
      );
    } finally {
      setAvatarStatus("idle");
      setSubmitting(false);
    }
  };

  return (
    <div class="mx-auto max-w-3xl">
      <PageHeader
        title={
          editingBook
            ? props.admin
              ? "Manage lorebook"
              : "Edit lorebook"
            : "Create a lorebook"
        }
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
          title="Import a Charia lorebook file or a SillyTavern World Info / V2 character book"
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
              onFileChange={(file) => {
                setAvatarError(null);
                setAvatarFile(file);
                if (file) setAvatarCleared(false);
              }}
              currentUrl={
                avatarCleared() ? null : (editingBook?.avatarUrl ?? null)
              }
              onRemove={() => setAvatarCleared(true)}
              removable={
                avatarFile() !== null || Boolean(editingBook?.avatarUrl)
              }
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
              hint="Markdown, HTML, and scoped <style> CSS are supported. Use theme variables like var(--ctp-mauve) for colors."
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

            <LabeledField
              id="lorebook-language"
              label="Default language"
              hint="Write your lorebook in one language first. You can add translations later from the lorebook's page."
              error={errors().languages}
            >
              <Select
                value={languages()[0] ?? DEFAULT_LANGUAGE}
                onValueChange={(value) => {
                  if (!value) return;
                  setLanguages([value]);
                  clear("languages");
                }}
                items={LANGUAGES.map((language) => ({
                  value: language,
                  label: language,
                }))}
              >
                <SelectTrigger id="lorebook-language" class="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <For each={LANGUAGES}>
                    {(language) => (
                      <SelectItem value={language} label={language}>
                        {language}
                      </SelectItem>
                    )}
                  </For>
                </SelectContent>
              </Select>
            </LabeledField>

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
              section, ordered by insertion order. Entry content supports
              Markdown, HTML, and scoped {"<style>"} CSS.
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
            onClick={() =>
              navigate(
                editingBook
                  ? `/lorebooks/${editingBook.slug}`
                  : "/lorebooks",
              )
            }
          >
            Cancel
          </Button>
          <Show when={!editingBook}>
            <Button type="button" variant="outline" class="w-full sm:w-auto">
              Save draft
            </Button>
          </Show>
          <Button
            type="submit"
            class="w-full sm:w-auto"
            disabled={submitting() || avatarStatus() !== "idle"}
          >
            <PlusIcon class="size-4" />
            {submitting()
              ? avatarStatus() === "uploading"
                ? "Uploading…"
                : editingBook
                  ? "Saving…"
                  : "Publishing…"
              : editingBook
                ? "Save changes"
                : "Publish"}
          </Button>
        </div>
        <Show when={submitError()}>
          <p class="text-destructive text-right text-sm" role="alert">
            {submitError()}
          </p>
        </Show>
      </form>

      <Show when={props.admin && editingBook}>
        <Card class="border-destructive/40 mt-6">
          <CardHeader>
            <CardTitle>Danger zone</CardTitle>
            <CardDescription>
              Permanently delete this lorebook and its avatar upload. This
              cannot be undone.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button
              type="button"
              variant="destructive"
              onClick={() => setAdminDeleteOpen(true)}
            >
              <TrashIcon class="size-4" />
              Delete lorebook
            </Button>
          </CardContent>
        </Card>
      </Show>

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

      <ConfirmDialog
        open={adminDeleteOpen()}
        onOpenChange={setAdminDeleteOpen}
        title="Delete lorebook"
        description="This permanently deletes the lorebook and its avatar. This cannot be undone."
        confirmLabel="Delete lorebook"
        busyLabel="Deleting…"
        onConfirm={async () => {
          if (!editingBook) return;
          await deleteAdminLorebook(editingBook.slug);
          navigate("/lorebooks", { replace: true });
        }}
      />
    </div>
  );
}

export function CreateLorebookPage() {
  return <LorebookForm />;
}

export function EditLorebookPage() {
  const params = useParams();
  const data = createMemo(async () => {
    try {
      return await fetchLorebook(params.lorebook_id ?? "");
    } catch {
      return null;
    }
  });
  return (
    <Loading
      fallback={
        <p class="text-muted-foreground py-12 text-center text-sm">
          Loading…
        </p>
      }
    >
      <Show
        when={data()}
        fallback={
          <NotFoundPanel
            title="Lorebook not found"
            description="We couldn't find that lorebook. It may have been renamed or removed."
            backHref="/my_lorebooks"
            backLabel="Back to My Lorebooks"
          />
        }
      >
        {(book) => <LorebookForm editing={book()} />}
      </Show>
    </Loading>
  );
}

function AdminBotPanel() {
  const params = useParams();
  const data = createMemo(async () => {
    try {
      return await fetchBot(params.bot_id ?? "");
    } catch {
      return null;
    }
  });
  return (
    <Loading
      fallback={
        <p class="text-muted-foreground py-12 text-center text-sm">
          Loading…
        </p>
      }
    >
      <Show
        when={data()}
        fallback={
          <NotFoundPanel
            title="Bot not found"
            description="We couldn't find that bot. It may have been renamed or removed."
            backHref="/bots"
            backLabel="Back to Bots"
          />
        }
      >
        {(bot) => <BotForm editing={bot()} admin />}
      </Show>
    </Loading>
  );
}

/** Staff-only full editor for any bot, regardless of owner or visibility. */
export function AdminBotPage() {
  return (
    <AdminGate
      title="Manage bot"
      description="Edit any bot as staff, regardless of owner or visibility."
    >
      <AdminBotPanel />
    </AdminGate>
  );
}

function AdminLorebookPanel() {
  const params = useParams();
  const data = createMemo(async () => {
    try {
      return await fetchLorebook(params.lorebook_id ?? "");
    } catch {
      return null;
    }
  });
  return (
    <Loading
      fallback={
        <p class="text-muted-foreground py-12 text-center text-sm">
          Loading…
        </p>
      }
    >
      <Show
        when={data()}
        fallback={
          <NotFoundPanel
            title="Lorebook not found"
            description="We couldn't find that lorebook. It may have been renamed or removed."
            backHref="/lorebooks"
            backLabel="Back to Lorebooks"
          />
        }
      >
        {(book) => <LorebookForm editing={book()} admin />}
      </Show>
    </Loading>
  );
}

/** Staff-only full editor for any lorebook, regardless of owner or visibility. */
export function AdminLorebookPage() {
  return (
    <AdminGate
      title="Manage lorebook"
      description="Edit any lorebook as staff, regardless of owner or visibility."
    >
      <AdminLorebookPanel />
    </AdminGate>
  );
}
