import { useNavigate } from "@solidjs/router";
import { For, Show, createEffect, createMemo, createSignal, onSettled } from "solid-js";

import { BehaviorSettingsFields } from "~/components/behavior-settings";
import { FieldError, LabeledField } from "~/components/form-field";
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
} from "~/components/icons";
import { PageHeader } from "~/components/page-header";
import { TagField } from "~/components/tag-field";
import { Button } from "~/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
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
  buildSystemPrompt,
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
import { createBot, createLorebook, deleteUpload, ApiError } from "~/lib/content";
import { isUploadableImage, toWebpFile } from "~/lib/image";
import {
  clearBotDraft,
  loadBotDraft,
  saveBotDraft,
  type BotDraftFields,
} from "~/lib/drafts";
import {
  botFormSchema,
  fieldErrors,
  lorebookFormSchema,
  type Visibility,
} from "~/lib/schemas";
import { uploadFiles } from "~/lib/uploadthing";

export interface CreatePageProps {
  kind: "bots" | "lorebooks";
}

const CONFIG = {
  bots: {
    title: "Create a bot",
    description:
      "Shape a character — or a whole world — then give it a voice.",
    namePlaceholder: "e.g. Lyra Starweaver or My Hero Academia RP",
    bodyLabel: "Opening message",
    bodyPlaceholder:
      "Write the first thing your bot says when a session starts...",
    base: "/bots",
  },
  lorebooks: {
    title: "Create a lorebook",
    description:
      "Collect the people, places, and rules that keep your world consistent.",
    namePlaceholder: "e.g. Aetheria Atlas",
    bodyLabel: "First entry",
    bodyPlaceholder:
      "Describe a place, faction, or rule of your world...",
    base: "/lorebooks",
  },
} as const;

/** Language used for a bot's greetings before the creator adds more. */
const DEFAULT_LANGUAGE = "English";

/** Shared create form for lorebooks. */
export function CreatePage(props: CreatePageProps) {
  const config = CONFIG[props.kind];
  const navigate = useNavigate();
  const { errors, setErrors, clear } = createFormErrors();

  const [name, setName] = createSignal("");
  const [summary, setSummary] = createSignal("");
  const [body, setBody] = createSignal("");
  const [tags, setTags] = createSignal<string[]>([]);
  const [visibility, setVisibility] = createSignal<Visibility>("public");
  const [submitting, setSubmitting] = createSignal(false);
  const [submitError, setSubmitError] = createSignal<string | null>(null);

  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    const parsed = lorebookFormSchema.safeParse({
      name: name(),
      summary: summary(),
      body: body(),
      tags: tags(),
      visibility: visibility(),
    });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    setSubmitError(null);
    setSubmitting(true);
    try {
      const lorebook = await createLorebook(parsed.data);
      void loadTags(true);
      navigate(`${config.base}/${lorebook.slug}`, { replace: true });
    } catch (error) {
      setSubmitError(
        error instanceof Error ? error.message : "Could not publish.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const Icon = props.kind === "bots" ? BotIcon : BookIcon;

  return (
    <div class="mx-auto max-w-3xl">
      <PageHeader title={config.title} description={config.description} />

      <form onSubmit={submit} class="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle class="flex items-center gap-2 text-base">
              <span class="bg-primary/10 text-primary grid size-8 place-items-center rounded-lg">
                <Icon class="size-4" />
              </span>
              Basics
            </CardTitle>
            <CardDescription>
              The details people see while browsing.
            </CardDescription>
          </CardHeader>
          <CardContent class="space-y-4">
            <LabeledField
              id="create-name"
              label="Name"
              error={errors().name}
            >
              <Input
                id="create-name"
                value={name()}
                aria-invalid={errors().name ? "true" : undefined}
                onValueChange={(value) => {
                  setName(value);
                  clear("name");
                }}
                placeholder={config.namePlaceholder}
              />
            </LabeledField>

            <LabeledField
              id="create-summary"
              label="Short summary"
              error={errors().summary}
            >
              <Input
                id="create-summary"
                value={summary()}
                aria-invalid={errors().summary ? "true" : undefined}
                onValueChange={(value) => {
                  setSummary(value);
                  clear("summary");
                }}
                placeholder="One sentence that sells it."
              />
            </LabeledField>

            <TagField
              id="create-tags"
              name="tags"
              label="Tags"
              value={tags()}
              onValueChange={(next) => {
                setTags(next);
                clear("tags");
              }}
              max={8}
              placeholder="Search or add tags…"
              description="Pick existing tags or create new ones. Up to 8."
              error={errors().tags}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle class="text-base">Voice &amp; content</CardTitle>
            <CardDescription>
              Set the opening tone of your{" "}
              {props.kind === "bots" ? "character" : "world"}.
            </CardDescription>
          </CardHeader>
          <CardContent class="space-y-4">
            <LabeledField
              id="create-body"
              label={config.bodyLabel}
              error={errors().body}
            >
              <Textarea
                id="create-body"
                value={body()}
                aria-invalid={errors().body ? "true" : undefined}
                onInput={(event) => {
                  setBody(event.currentTarget.value);
                  clear("body");
                }}
                placeholder={config.bodyPlaceholder}
                rows={6}
              />
            </LabeledField>

            <VisibilitySelect
              id="create-visibility"
              value={visibility()}
              onChange={setVisibility}
            />

            <Show when={submitError()}>
              <p class="text-destructive text-sm" role="alert">
                {submitError()}
              </p>
            </Show>
          </CardContent>
          <CardFooter class="flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" class="w-full sm:w-auto">
              Save draft
            </Button>
            <Button
              type="submit"
              class="w-full sm:w-auto"
              disabled={submitting()}
            >
              <PlusIcon class="size-4" />
              {submitting() ? "Publishing…" : "Publish"}
            </Button>
          </CardFooter>
        </Card>
      </form>
    </div>
  );
}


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
      greetingsHaveText(fields.greetings),
  );
}

/** Full bot creation form: Info (card-facing) + Definition (behaviour). */
export function CreateBotPage() {
  const navigate = useNavigate();
  const { errors, setErrors, clear } = createFormErrors();

  const [avatarPreview, setAvatarPreview] = createSignal<string | null>(null);
  const [avatarStatus, setAvatarStatus] = createSignal<
    "idle" | "processing" | "uploading"
  >("idle");
  const [avatarError, setAvatarError] = createSignal<string | null>(null);
  const [fileInput, setFileInput] = createSignal<HTMLInputElement>();
  const [submitting, setSubmitting] = createSignal(false);
  const [submitError, setSubmitError] = createSignal<string | null>(null);

  // The resized WebP is held locally until the form is submitted, so
  // abandoning the form never uploads (or orphans) a file.
  const [avatarFile, setAvatarFile] = createSignal<File | null>(null);
  let avatarObjectUrl: string | null = null;
  onSettled(() => () => {
    if (avatarObjectUrl) URL.revokeObjectURL(avatarObjectUrl);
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

  const activeGreetings = () => greetingsByLang()[activeLanguage()] ?? [];
  const activeDefaultId = () =>
    defaultsByLang()[activeLanguage()] ?? activeGreetings()[0]?.id ?? "";

  const setActiveGreetings = (next: GreetingDraft[]) =>
    setGreetingsByLang((prev) => ({ ...prev, [activeLanguage()]: next }));
  const setActiveDefault = (id: string) =>
    setDefaultsByLang((prev) => ({ ...prev, [activeLanguage()]: id }));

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

  const promptPreview = createMemo(() =>
    buildSystemPrompt({
      description: description(),
      scenario: scenario(),
      behavior: behavior(),
      customInstruction: customInstruction(),
    }),
  );

  const pickAvatar = async (event: Event) => {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    setAvatarError(null);
    if (!isUploadableImage(file)) {
      setAvatarError("Choose an image file under 10 MB.");
      input.value = "";
      return;
    }

    setAvatarStatus("processing");
    try {
      // Resize/clip locally now; the upload happens on submit.
      const webp = await toWebpFile(file);
      setAvatarFile(webp);
      setAvatarLocalPreview(webp);
    } catch {
      setAvatarError("Could not process that image. Please try another.");
      setAvatarFile(null);
      setAvatarLocalPreview(null);
    } finally {
      setAvatarStatus("idle");
    }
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
    } satisfies BotDraftFields,
    avatar: avatarFile(),
  }));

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
    clearAvatar();
    setRestored(false);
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

  const submit = async (event: SubmitEvent) => {
    event.preventDefault();

    const greetings: Record<
      string,
      { greetings: { text: string; label: string }[]; default: number }
    > = {};
    for (const language of languages()) {
      const list = greetingsByLang()[language] ?? [];
      const defaultId = defaultsByLang()[language] ?? list[0]?.id;
      greetings[language] = {
        greetings: list.map(({ text, label }) => ({ text, label })),
        default: Math.max(
          0,
          list.findIndex((greeting) => greeting.id === defaultId),
        ),
      };
    }

    const parsed = botFormSchema.safeParse({
      name: name(),
      tagline: tagline(),
      creatorNote: creatorNote(),
      inChatName: inChatName(),
      tags: tags(),
      languages: languages(),
      visibility: visibility(),
      anonymous: anonymous(),
      nsfw: nsfw(),
      description: description(),
      scenario: scenario(),
      greetings,
      behavior: behavior(),
      customInstruction: customInstruction(),
    });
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
        description="Shape a character — or a whole world — then give it a voice."
      />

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
            <div class="flex items-center gap-4">
              <div class="bg-muted text-muted-foreground grid size-20 shrink-0 place-items-center overflow-hidden rounded-lg">
                <Show
                  when={avatarPreview()}
                  fallback={<BotIcon class="size-8" />}
                >
                  {(src) => (
                    <img
                      src={src()}
                      alt="Avatar preview"
                      class="size-full object-cover"
                    />
                  )}
                </Show>
              </div>
              <div class="space-y-2">
                <div class="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={avatarStatus() !== "idle"}
                    onClick={() => fileInput()?.click()}
                  >
                    <PlusIcon class="size-4" />
                    {avatarStatus() === "processing"
                      ? "Processing…"
                      : "Upload image"}
                  </Button>
                  <Show when={avatarPreview()}>
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={clearAvatar}
                    >
                      Remove
                    </Button>
                  </Show>
                </div>
                <p class="text-muted-foreground text-xs">
                  PNG, JPG, or WebP — resized to 512px automatically.
                </p>
                <Show when={avatarError()}>
                  {(message) => (
                    <p class="text-destructive text-xs" role="alert">
                      {message()}
                    </p>
                  )}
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
              max={8}
              placeholder="Search or add tags…"
              description="Optional — but bots need at least 3 tags to appear in catalogs. Up to 8."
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
              hint="Start from a character or world template, then keep only the lines you need."
              error={errors().description}
              action={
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
              hint="Where and when it happens, the situation, and what the user is doing there."
              error={errors().scenario}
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
                  class="h-10 w-full justify-start gap-2 rounded-lg px-3 font-normal data-[size=default]:h-10"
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
                </SelectTrigger>
                <SelectContent>
                  <For each={languages()}>
                    {(language) => (
                      <SelectItem value={language} label={language}>
                        {language}
                      </SelectItem>
                    )}
                  </For>
                </SelectContent>
              </Select>
            </Show>

            <GreetingList
              value={activeGreetings()}
              defaultId={activeDefaultId()}
              onChange={setActiveGreetings}
              onDefaultChange={setActiveDefault}
              error={errors().greetings}
              onEdit={() => clear("greetings")}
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
              are folded into a hidden system prompt.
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
              hint="Free-form rules appended to the end of the hidden system prompt."
              error={errors().customInstruction}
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
                {showPrompt() ? "Hide system prompt" : "Preview system prompt"}
              </Button>
              <Show when={showPrompt()}>
                <pre class="bg-muted text-muted-foreground mt-3 max-h-64 overflow-auto rounded-lg p-3 text-xs whitespace-pre-wrap">
                  {promptPreview()}
                </pre>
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
    </div>
  );
}

export const CreateLorebookPage = () => <CreatePage kind="lorebooks" />;
