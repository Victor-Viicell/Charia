import { useNavigate, useParams } from "@solidjs/router";
import { For, Show, createEffect, createMemo, createSignal } from "solid-js";

import { ConfirmDialog } from "~/components/confirm-dialog";
import { LabeledField } from "~/components/form-field";
import {
  ArrowLeftIcon,
  BookIcon,
  ChevronRightIcon,
  EyeIcon,
  LanguagesIcon,
  PlusIcon,
  SparklesIcon,
  SquareIcon,
  TrashIcon,
} from "~/components/icons";
import { PageHeader } from "~/components/page-header";
import { RichText } from "~/components/rich-text";
import { Badge } from "~/components/ui/badge";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";

import { Textarea } from "~/components/ui/textarea";
import { LANGUAGES } from "~/lib/catalog";
import {
  fetchBot,
  fetchLorebook,
  translateFieldTextStream,
  updateBotLocalization,
  updateLorebookLocalization,
  type BotRecord,
  type LorebookRecord,
} from "~/lib/content";
import {
  defaultLanguageOf,
  type BotTranslation,
  type BotTranslations,
  type LorebookEntryTranslation,
  type LorebookTranslation,
  type LorebookTranslations,
} from "~/lib/localization";
import { useUnsavedChangesGuard } from "~/lib/unsaved-changes";

const BOT_TRANSLATION_FIELDS: (keyof BotTranslation)[] = [
  "tagline",
  "inChatName",
  "creatorNote",
  "description",
  "scenario",
  "customInstruction",
  "postHistoryInstruction",
];

function cloneGreetings(
  source: BotRecord["greetings"][string] | undefined,
): BotRecord["greetings"][string] | undefined {
  if (!source) return undefined;
  return {
    greetings: source.greetings.map((greeting) => ({ ...greeting })),
    default: source.default,
  };
}

function botLanguageSummary(
  translations: BotTranslations,
  language: string,
): string {
  const entry = translations[language] ?? {};
  const filled = BOT_TRANSLATION_FIELDS.filter((field) => {
    const value = entry[field];
    return typeof value === "string" && value.trim().length > 0;
  }).length;
  return `${filled} of ${BOT_TRANSLATION_FIELDS.length} fields translated`;
}

function lorebookLanguageSummary(
  book: LorebookRecord | null,
  translations: LorebookTranslations,
  language: string,
): string {
  const entry = translations[language] ?? {};
  const entries = entry.entries ?? {};
  const entryCount = book?.entries?.length ?? 0;
  const total = 3 + entryCount * 4;
  let filled = 0;
  if (entry.name?.trim()) filled += 1;
  if (entry.summary?.trim()) filled += 1;
  if (entry.creatorNote?.trim()) filled += 1;
  for (let index = 0; index < entryCount; index += 1) {
    const item = entries[String(index)];
    if (!item) continue;
    if (item.title?.trim()) filled += 1;
    if (item.content?.trim()) filled += 1;
    if (item.keywords?.length) filled += 1;
    if (item.secondaryKeywords?.length) filled += 1;
  }
  return `${filled} of ${total} fields translated`;
}

interface TranslateFieldProps {
  id: string;
  label: string;
  source: string;
  value: string;
  onChange: (value: string) => void;
  onTranslate: (
    sourceText: string,
    context: string,
    options: {
      signal: AbortSignal;
      onDelta: (text: string) => void;
      rich: boolean;
    },
  ) => Promise<string>;
  defaultLanguage: string;
  targetLanguage: string;
  multiline?: boolean;
  rows?: number;
  placeholder?: string;
  /** Field renders through the rich-text pipeline; preserve markup and preview it. */
  rich?: boolean;
}

/** One field with its default-language reference and an AI translate button. */
function TranslateField(props: TranslateFieldProps) {
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  const [referenceOpen, setReferenceOpen] = createSignal(false);
  const [previewOpen, setPreviewOpen] = createSignal(false);
  let controller: AbortController | null = null;

  const run = async () => {
    if (busy()) {
      controller?.abort();
      return;
    }
    if (!props.source.trim()) {
      setError("Nothing to translate in the default language.");
      return;
    }
    setBusy(true);
    setError(null);
    const abort = new AbortController();
    controller = abort;
    let accumulated = "";
    try {
      const translated = await props.onTranslate(props.source, props.label, {
        signal: abort.signal,
        onDelta: (chunk) => {
          accumulated += chunk;
          props.onChange(accumulated);
        },
        rich: Boolean(props.rich),
      });
      if (translated.trim()) props.onChange(translated);
    } catch (caught) {
      if (!(caught instanceof Error && caught.name === "AbortError")) {
        setError(
          caught instanceof Error ? caught.message : "Could not translate.",
        );
      }
    } finally {
      if (controller === abort) controller = null;
      setBusy(false);
    }
  };

  return (
    <>
      <LabeledField
        id={props.id}
        label={props.label}
        error={error() ?? undefined}
        action={
          <div class="flex items-center gap-1.5">
            <Show when={props.rich}>
              <Button
                type="button"
                variant="ghost"
                size="xs"
                disabled={!props.value.trim()}
                title="Preview the translated field with rich formatting"
                onClick={() => setPreviewOpen(true)}
              >
                <EyeIcon class="size-3.5" />
                Preview
              </Button>
            </Show>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              title={`View the ${props.defaultLanguage} reference`}
              onClick={() => setReferenceOpen(true)}
            >
              <BookIcon class="size-3.5" />
              Reference
            </Button>
            <Show
              when={busy()}
              fallback={
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  title={`Translate from ${props.defaultLanguage} to ${props.targetLanguage} with AI`}
                  onClick={() => void run()}
                >
                  <SparklesIcon class="size-3.5" />
                  Translate
                </Button>
              }
            >
              <Button
                type="button"
                variant="outline"
                size="xs"
                title="Stop translating"
                onClick={() => void run()}
              >
                <SquareIcon class="size-3.5" />
                Stop
              </Button>
            </Show>
          </div>
        }
      >
        <Show
          when={props.multiline}
          fallback={
            <Input
              id={props.id}
              value={props.value}
              placeholder={props.placeholder}
              onValueChange={(value) => props.onChange(value)}
            />
          }
        >
          <Textarea
            id={props.id}
            rows={props.rows ?? 5}
            value={props.value}
            placeholder={props.placeholder}
            onInput={(event) => props.onChange(event.currentTarget.value)}
          />
        </Show>
      </LabeledField>

      <Show when={busy() && props.rich}>
        <div class="space-y-1">
          <span class="text-muted-foreground text-xs">Streaming preview</span>
          <div class="border-border bg-muted/30 max-h-48 overflow-y-auto rounded-lg border p-3">
            <RichText
              text={props.value}
              cursor={true}
              class="text-sm leading-relaxed"
            />
          </div>
        </div>
      </Show>

      <Dialog open={referenceOpen()} onOpenChange={setReferenceOpen}>
        <DialogContent class="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {props.label} — {props.defaultLanguage}
            </DialogTitle>
            <DialogDescription>
              Reference text from the default language, used for the{" "}
              {props.targetLanguage} translation.
            </DialogDescription>
          </DialogHeader>
          <div class="bg-muted/40 max-h-[60dvh] overflow-y-auto rounded-lg border p-3 text-sm leading-relaxed">
            <Show
              when={props.source.trim()}
              fallback={<span class="text-muted-foreground">—</span>}
            >
              <Show
                when={props.rich}
                fallback={
                  <p class="whitespace-pre-wrap">{props.source}</p>
                }
              >
                <RichText text={props.source} />
              </Show>
            </Show>
          </div>
        </DialogContent>
      </Dialog>

      <Show when={props.rich}>
        <Dialog open={previewOpen()} onOpenChange={setPreviewOpen}>
          <DialogContent class="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>
                {props.label} — {props.targetLanguage}
              </DialogTitle>
              <DialogDescription>
                Preview of the translated field with Markdown, HTML, and scoped{" "}
                {"<style>"} CSS applied. Edit the raw text in the field to
                change it.
              </DialogDescription>
            </DialogHeader>
            <div class="bg-muted/40 max-h-[60dvh] overflow-y-auto rounded-lg border p-3 text-sm leading-relaxed">
              <RichText text={props.value} />
            </div>
          </DialogContent>
        </Dialog>
      </Show>
    </>
  );
}

interface LanguageChooserProps {
  defaultLanguage: string;
  languages: string[];
  summaries: Record<string, string>;
  hrefFor: (language: string) => string;
  onAdd: (language: string) => Promise<void>;
  onRemove: (language: string) => Promise<void>;
  busy: boolean;
  error: string | null;
}

/** Language overview: default source plus a row per target language. */
function LanguageChooser(props: LanguageChooserProps) {
  const [choice, setChoice] = createSignal("");
  const [localError, setLocalError] = createSignal<string | null>(null);
  const [pendingRemove, setPendingRemove] = createSignal<string | null>(null);

  const targets = () => props.languages.slice(1);
  const available = createMemo(() =>
    LANGUAGES.filter((language) => !props.languages.includes(language)),
  );

  const add = async () => {
    const language = choice().trim();
    if (!language || props.busy) return;
    if (props.languages.includes(language)) {
      setLocalError("That language is already added.");
      return;
    }
    setLocalError(null);
    await props.onAdd(language);
    setChoice("");
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle class="flex items-center gap-2 text-base">
          <span class="bg-primary/10 text-primary grid size-8 place-items-center rounded-lg">
            <LanguagesIcon class="size-4" />
          </span>
          Languages
        </CardTitle>
        <CardDescription>
          Pick a language to open its translation page. Each language keeps its
          own fields and falls back to the default language when left empty.
        </CardDescription>
      </CardHeader>
      <CardContent class="space-y-4">
        <div class="bg-muted/40 flex items-center gap-3 rounded-lg border px-3 py-2.5">
          <span class="bg-primary text-primary-foreground grid size-9 shrink-0 place-items-center rounded-full">
            <LanguagesIcon class="size-4" />
          </span>
          <span class="min-w-0 flex-1">
            <span class="block truncate text-sm font-medium">
              {props.defaultLanguage}
            </span>
            <span class="text-muted-foreground block text-xs">
              Default language · source for translations
            </span>
          </span>
          <Badge variant="secondary">Default</Badge>
        </div>

        <Show
          when={targets().length > 0}
          fallback={
            <p class="text-muted-foreground py-4 text-center text-sm">
              No translation languages yet. Add one below to start.
            </p>
          }
        >
          <div class="space-y-2">
            <For each={targets()}>
              {(language) => (
                <div class="flex items-center gap-2 rounded-lg border p-2">
                  <a
                    href={props.hrefFor(language)}
                    class="hover:bg-muted flex min-w-0 flex-1 items-center gap-3 rounded-lg px-2 py-1.5 transition-colors"
                  >
                    <span class="bg-primary/10 text-primary grid size-9 shrink-0 place-items-center rounded-full">
                      <LanguagesIcon class="size-4" />
                    </span>
                    <span class="min-w-0 flex-1">
                      <span class="block truncate text-sm font-medium">
                        {language}
                      </span>
                      <span class="text-muted-foreground block truncate text-xs">
                        {props.summaries[language] ??
                          "No translated fields yet"}
                      </span>
                    </span>
                    <ChevronRightIcon class="text-muted-foreground size-4 shrink-0" />
                  </a>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    disabled={props.busy}
                    aria-label={`Remove ${language}`}
                    title={`Remove ${language}`}
                    onClick={() => setPendingRemove(language)}
                  >
                    <TrashIcon class="size-4" />
                  </Button>
                </div>
              )}
            </For>
          </div>
        </Show>

        <Show when={available().length > 0}>
          <div class="flex flex-wrap items-center gap-2">
            <Select
              value={choice()}
              onValueChange={(value) => {
                setChoice(value ? String(value) : "");
                setLocalError(null);
              }}
              items={available().map((language) => ({
                value: language,
                label: language,
              }))}
            >
              <SelectTrigger
                id="localize-add-language"
                aria-label="Add target language"
                class="w-full sm:w-52"
              >
                <SelectValue placeholder="Choose a language…" />
              </SelectTrigger>
              <SelectContent>
                <For each={available()}>
                  {(language) => (
                    <SelectItem value={language} label={language}>
                      {language}
                    </SelectItem>
                  )}
                </For>
              </SelectContent>
            </Select>
            <Button
              type="button"
              variant="outline"
              disabled={!choice() || props.busy}
              onClick={() => void add()}
            >
              <PlusIcon class="size-4" />
              Add language
            </Button>
          </div>
        </Show>

        <Show when={localError() ?? props.error}>
          {(message) => (
            <p class="text-destructive text-xs" role="alert">
              {message()}
            </p>
          )}
        </Show>
      </CardContent>

      <ConfirmDialog
        open={pendingRemove() !== null}
        onOpenChange={(open) => {
          if (!open) setPendingRemove(null);
        }}
        title="Remove this language?"
        description={`“${pendingRemove() ?? "This language"}” and its translations will be removed from this content.`}
        confirmLabel="Remove language"
        busyLabel="Removing…"
        onConfirm={async () => {
          const language = pendingRemove();
          if (language) await props.onRemove(language);
          setPendingRemove(null);
        }}
      />
    </Card>
  );
}

interface LocalizeShellProps {
  kind: "bot" | "lorebook";
  slug: string;
  title: string;
  description: string;
  backHref?: string;
  backLabel?: string;
  loading: boolean;
  error: string | null;
  notOwner: boolean;
  saving?: boolean;
  saveError?: string | null;
  saved?: boolean;
  onSave?: () => void;
  children: any;
}

function LocalizeShell(props: LocalizeShellProps) {
  const backHref = () =>
    props.backHref ??
    (props.kind === "bot"
      ? `/bots/${encodeURIComponent(props.slug)}`
      : `/lorebooks/${encodeURIComponent(props.slug)}`);
  const backLabel = () =>
    props.backLabel ?? (props.kind === "bot" ? "Back to bot" : "Back to lorebook");

  return (
    <div class="mx-auto max-w-3xl">
      <div class="mb-3">
        <a
          href={backHref()}
          class="text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 text-sm"
        >
          <ArrowLeftIcon class="size-4" />
          {backLabel()}
        </a>
      </div>

      <PageHeader title={props.title} description={props.description} />

      <Show
        when={!props.loading}
        fallback={
          <p class="text-muted-foreground py-12 text-center text-sm">
            Loading…
          </p>
        }
      >
        <Show when={props.error}>
          {(message) => (
            <p class="text-destructive text-sm" role="alert">
              {message()}
            </p>
          )}
        </Show>

        <Show when={props.notOwner}>
          <p class="text-destructive text-sm" role="alert">
            You can only localize your own{" "}
            {props.kind === "bot" ? "bots" : "lorebooks"}.
          </p>
        </Show>

        <Show when={!props.error && !props.notOwner}>
          <div class="space-y-6">
            {props.children}

            <Show when={props.onSave}>
              <Show when={props.saveError}>
                {(message) => (
                  <p class="text-destructive text-sm" role="alert">
                    {message()}
                  </p>
                )}
              </Show>
              <Show when={props.saved}>
                <p class="text-sm font-medium" role="status">
                  Translations saved.
                </p>
              </Show>
              <div class="flex justify-end">
                <Button
                  type="button"
                  disabled={props.saving}
                  onClick={() => props.onSave?.()}
                >
                  {props.saving ? "Saving…" : "Save translations"}
                </Button>
              </div>
            </Show>
          </div>
        </Show>
      </Show>
    </div>
  );
}

/** Bot language chooser at `/bots/:bot_id/localize`. */
export function LocalizeBotPage() {
  const params = useParams();
  const navigate = useNavigate();
  const slug = () => (params.bot_id ?? "").trim();

  const [loading, setLoading] = createSignal(true);
  const [loadError, setLoadError] = createSignal<string | null>(null);
  const [notOwner, setNotOwner] = createSignal(false);
  const [bot, setBot] = createSignal<BotRecord | null>(null);
  const [languages, setLanguages] = createSignal<string[]>([]);
  const [translations, setTranslations] = createSignal<BotTranslations>({});
  const [greetingsByLang, setGreetingsByLang] = createSignal<
    BotRecord["greetings"]
  >({});
  const [busy, setBusy] = createSignal(false);
  const [actionError, setActionError] = createSignal<string | null>(null);

  createEffect(
    () => slug(),
    (key) => {
      setLoading(true);
      setLoadError(null);
      setNotOwner(false);
      setBot(null);
      setActionError(null);
      if (!key) {
        setLoading(false);
        return;
      }
      void (async () => {
        try {
          const record = await fetchBot(key);
          if (!record.isOwner) {
            setNotOwner(true);
            return;
          }
          const langs = record.languages?.length
            ? record.languages
            : [defaultLanguageOf(record.languages)];
          setBot(record);
          setLanguages(langs);
          setTranslations(record.translations ?? {});
          setGreetingsByLang(record.greetings ?? {});
        } catch (caught) {
          setLoadError(
            caught instanceof Error ? caught.message : "Could not load the bot.",
          );
        } finally {
          setLoading(false);
        }
      })();
    },
  );

  const defaultLanguage = () => defaultLanguageOf(languages());
  const summaries = createMemo(() => {
    const result: Record<string, string> = {};
    for (const language of languages().slice(1)) {
      result[language] = botLanguageSummary(translations(), language);
    }
    return result;
  });

  const addLanguage = async (language: string) => {
    if (busy()) return;
    setBusy(true);
    setActionError(null);
    const nextLanguages = [...languages(), language];
    const nextTranslations: BotTranslations = {
      ...translations(),
      [language]: translations()[language] ?? {},
    };
    const nextGreetings = { ...greetingsByLang() };
    if (!nextGreetings[language]) {
      const cloned = cloneGreetings(nextGreetings[defaultLanguage()]);
      if (cloned) nextGreetings[language] = cloned;
    }
    try {
      await updateBotLocalization(slug(), {
        languages: nextLanguages,
        translations: nextTranslations,
        greetings: nextGreetings,
      });
      setLanguages(nextLanguages);
      setTranslations(nextTranslations);
      setGreetingsByLang(nextGreetings);
      navigate(`/bots/${encodeURIComponent(slug())}/localize/${encodeURIComponent(language)}`);
    } catch (caught) {
      setActionError(
        caught instanceof Error ? caught.message : "Could not add the language.",
      );
    } finally {
      setBusy(false);
    }
  };

  const removeLanguage = async (language: string) => {
    if (busy()) return;
    setBusy(true);
    setActionError(null);
    const nextLanguages = languages().filter((entry) => entry !== language);
    const nextTranslations = { ...translations() };
    delete nextTranslations[language];
    const nextGreetings = { ...greetingsByLang() };
    delete nextGreetings[language];
    try {
      await updateBotLocalization(slug(), {
        languages: nextLanguages,
        translations: nextTranslations,
        greetings: nextGreetings,
      });
      setLanguages(nextLanguages);
      setTranslations(nextTranslations);
      setGreetingsByLang(nextGreetings);
    } catch (caught) {
      setActionError(
        caught instanceof Error
          ? caught.message
          : "Could not remove the language.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <LocalizeShell
      kind="bot"
      slug={slug()}
      title={`Localize ${bot()?.name ?? "bot"}`}
      description="Choose a language to translate to. Each language opens its own page with the fields to localize."
      loading={loading()}
      error={loadError()}
      notOwner={notOwner()}
    >
      <LanguageChooser
        defaultLanguage={defaultLanguage()}
        languages={languages()}
        summaries={summaries()}
        hrefFor={(language) =>
          `/bots/${encodeURIComponent(slug())}/localize/${encodeURIComponent(language)}`
        }
        onAdd={addLanguage}
        onRemove={removeLanguage}
        busy={busy()}
        error={actionError()}
      />
    </LocalizeShell>
  );
}

/** Per-language bot editor at `/bots/:bot_id/localize/:language`. */
export function LocalizeBotLanguagePage() {
  const params = useParams();
  const slug = () => (params.bot_id ?? "").trim();
  const language = () => (params.language ?? "").trim();

  const [loading, setLoading] = createSignal(true);
  const [loadError, setLoadError] = createSignal<string | null>(null);
  const [notOwner, setNotOwner] = createSignal(false);
  const [bot, setBot] = createSignal<BotRecord | null>(null);
  const [languages, setLanguages] = createSignal<string[]>([]);
  const [translations, setTranslations] = createSignal<BotTranslations>({});
  const [greetingsByLang, setGreetingsByLang] = createSignal<
    BotRecord["greetings"]
  >({});
  const [saving, setSaving] = createSignal(false);
  const [saveError, setSaveError] = createSignal<string | null>(null);
  const [saved, setSaved] = createSignal(false);
  const [dirty, setDirty] = createSignal(false);
  const unsavedGuard = useUnsavedChangesGuard(() => dirty());

  createEffect(
    () => [slug(), language()] as const,
    ([key, lang]) => {
      setLoading(true);
      setLoadError(null);
      setNotOwner(false);
      setBot(null);
      setSaved(false);
      setSaveError(null);
      setDirty(false);
      if (!key || !lang) {
        setLoading(false);
        return;
      }
      void (async () => {
        try {
          const record = await fetchBot(key);
          if (!record.isOwner) {
            setNotOwner(true);
            return;
          }
          const langs = record.languages?.length
            ? record.languages
            : [defaultLanguageOf(record.languages)];
          if (lang === defaultLanguageOf(langs)) {
            setLoadError(
              "That is the default language. Pick another language to localize.",
            );
            return;
          }
          let nextLanguages = langs;
          let nextDirty = false;
          if (!langs.includes(lang)) {
            nextLanguages = [...langs, lang];
            nextDirty = true;
          }
          const nextTranslations: BotTranslations = {
            ...(record.translations ?? {}),
          };
          if (!nextTranslations[lang]) {
            nextTranslations[lang] = {};
            nextDirty = true;
          }
          const nextGreetings = { ...(record.greetings ?? {}) };
          if (!nextGreetings[lang]) {
            const cloned = cloneGreetings(nextGreetings[defaultLanguageOf(langs)]);
            if (cloned) {
              nextGreetings[lang] = cloned;
              nextDirty = true;
            }
          }
          setBot(record);
          setLanguages(nextLanguages);
          setTranslations(nextTranslations);
          setGreetingsByLang(nextGreetings);
          setDirty(nextDirty);
        } catch (caught) {
          setLoadError(
            caught instanceof Error ? caught.message : "Could not load the bot.",
          );
        } finally {
          setLoading(false);
        }
      })();
    },
  );

  const defaultLanguage = () => defaultLanguageOf(languages());
  const defaultGreetings = () => greetingsByLang()[defaultLanguage()];
  const current = () => translations()[language()] ?? {};
  const targetGreetings = () => greetingsByLang()[language()];

  const updateField = (patch: Partial<BotTranslation>) => {
    const lang = language();
    if (!lang) return;
    setTranslations((prev) => ({
      ...prev,
      [lang]: { ...(prev[lang] ?? {}), ...patch },
    }));
    setSaved(false);
    setDirty(true);
  };

  const updateGreeting = (
    index: number,
    patch: Partial<{ text: string; label: string }>,
  ) => {
    const lang = language();
    if (!lang) return;
    setGreetingsByLang((prev) => {
      const entry = prev[lang];
      if (!entry) return prev;
      return {
        ...prev,
        [lang]: {
          ...entry,
          greetings: entry.greetings.map((greeting, greetingIndex) =>
            greetingIndex === index ? { ...greeting, ...patch } : greeting,
          ),
        },
      };
    });
    setSaved(false);
    setDirty(true);
  };

  const translate = async (
    text: string,
    context: string,
    options: {
      signal: AbortSignal;
      onDelta: (text: string) => void;
      rich: boolean;
    },
  ) => {
    const lang = language();
    if (!lang) throw new Error("Missing target language.");
    return translateFieldTextStream(
      {
        text,
        from: defaultLanguage(),
        to: lang,
        context: `bot ${context}`,
        rich: options.rich,
      },
      { signal: options.signal },
      { onDelta: options.onDelta },
    );
  };

  const save = async () => {
    setSaving(true);
    setSaveError(null);
    setSaved(false);
    try {
      await updateBotLocalization(slug(), {
        languages: languages(),
        translations: translations(),
        greetings: greetingsByLang(),
      });
      setDirty(false);
      setSaved(true);
    } catch (caught) {
      setSaveError(
        caught instanceof Error
          ? caught.message
          : "Could not save the translations.",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <LocalizeShell
        kind="bot"
        slug={slug()}
        backHref={`/bots/${encodeURIComponent(slug())}/localize`}
        backLabel="All languages"
        title={`Localize ${bot()?.name ?? "bot"} — ${language()}`}
        description={`Translate from ${defaultLanguage()} to ${language()}. Empty fields fall back to the default language.`}
        loading={loading()}
        error={loadError()}
        notOwner={notOwner()}
        saving={saving()}
        saveError={saveError()}
        saved={saved()}
        onSave={() => void save()}
      >
        <Show when={!loadError() && !notOwner()}>
          <Card>
            <CardHeader>
              <CardTitle class="text-base">
                {language()} translation
              </CardTitle>
              <CardDescription>
                Each field uses the {defaultLanguage()} version as reference.
              </CardDescription>
            </CardHeader>
            <CardContent class="space-y-5">
              <TranslateField
                id="localize-bot-tagline"
                label="Tagline"
                rich
                source={bot()?.tagline ?? ""}
                value={current().tagline ?? ""}
                defaultLanguage={defaultLanguage()}
                targetLanguage={language()}
                onChange={(value) => updateField({ tagline: value })}
                onTranslate={translate}
              />
              <TranslateField
                id="localize-bot-inchat-name"
                label="In-chat name"
                source={bot()?.inChatName ?? ""}
                value={current().inChatName ?? ""}
                defaultLanguage={defaultLanguage()}
                targetLanguage={language()}
                onChange={(value) => updateField({ inChatName: value })}
                onTranslate={translate}
              />
              <TranslateField
                id="localize-bot-creator-note"
                label="Creator's note"
                rich
                source={bot()?.creatorNote ?? ""}
                value={current().creatorNote ?? ""}
                defaultLanguage={defaultLanguage()}
                targetLanguage={language()}
                multiline
                rows={3}
                onChange={(value) => updateField({ creatorNote: value })}
                onTranslate={translate}
              />
              <TranslateField
                id="localize-bot-description"
                label="Description"
                rich
                source={bot()?.description ?? ""}
                value={current().description ?? ""}
                defaultLanguage={defaultLanguage()}
                targetLanguage={language()}
                multiline
                rows={10}
                onChange={(value) => updateField({ description: value })}
                onTranslate={translate}
              />
              <TranslateField
                id="localize-bot-scenario"
                label="Scenario"
                rich
                source={bot()?.scenario ?? ""}
                value={current().scenario ?? ""}
                defaultLanguage={defaultLanguage()}
                targetLanguage={language()}
                multiline
                rows={4}
                onChange={(value) => updateField({ scenario: value })}
                onTranslate={translate}
              />
              <TranslateField
                id="localize-bot-custom-instruction"
                label="Custom instruction"
                rich
                source={bot()?.customInstruction ?? ""}
                value={current().customInstruction ?? ""}
                defaultLanguage={defaultLanguage()}
                targetLanguage={language()}
                multiline
                rows={4}
                onChange={(value) => updateField({ customInstruction: value })}
                onTranslate={translate}
              />

              <TranslateField
                id="localize-bot-post-history-instruction"
                label="Post-history instruction"
                source={bot()?.postHistoryInstruction ?? ""}
                value={current().postHistoryInstruction ?? ""}
                defaultLanguage={defaultLanguage()}
                targetLanguage={language()}
                multiline
                rows={4}
                onChange={(value) =>
                  updateField({ postHistoryInstruction: value })
                }
                onTranslate={translate}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle class="text-base">
                {language()} greetings
              </CardTitle>
              <CardDescription>
                Localized opening messages for {language()}.
              </CardDescription>
            </CardHeader>
            <CardContent class="space-y-5">
              <For each={targetGreetings()?.greetings ?? []}>
                {(greeting, index) => (
                  <div class="space-y-3 rounded-lg border p-3">
                    <TranslateField
                      id={`localize-bot-greeting-${index()}`}
                      label={`Greeting ${index() + 1}`}
                      rich
                      source={defaultGreetings()?.greetings[index()]?.text ?? ""}
                      value={greeting.text}
                      defaultLanguage={defaultLanguage()}
                      targetLanguage={language()}
                      multiline
                      rows={4}
                      onChange={(value) =>
                        updateGreeting(index(), { text: value })
                      }
                      onTranslate={translate}
                    />
                    <TranslateField
                      id={`localize-bot-greeting-label-${index()}`}
                      label="Greeting label"
                      source={defaultGreetings()?.greetings[index()]?.label ?? ""}
                      value={greeting.label}
                      defaultLanguage={defaultLanguage()}
                      targetLanguage={language()}
                      onChange={(value) =>
                        updateGreeting(index(), { label: value })
                      }
                      onTranslate={translate}
                    />
                  </div>
                )}
              </For>
            </CardContent>
          </Card>
        </Show>
      </LocalizeShell>

      <ConfirmDialog
        open={unsavedGuard.open()}
        onOpenChange={(open) => {
          if (!open) unsavedGuard.keepEditing();
        }}
        title="Discard unsaved translations?"
        description="Your localization changes haven't been saved yet."
        confirmLabel="Discard changes"
        cancelLabel="Keep editing"
        onConfirm={() => unsavedGuard.leave()}
      />
    </>
  );
}

/** Lorebook language chooser at `/lorebooks/:lorebook_id/localize`. */
export function LocalizeLorebookPage() {
  const params = useParams();
  const navigate = useNavigate();
  const slug = () => (params.lorebook_id ?? "").trim();

  const [loading, setLoading] = createSignal(true);
  const [loadError, setLoadError] = createSignal<string | null>(null);
  const [notOwner, setNotOwner] = createSignal(false);
  const [book, setBook] = createSignal<LorebookRecord | null>(null);
  const [languages, setLanguages] = createSignal<string[]>([]);
  const [translations, setTranslations] = createSignal<LorebookTranslations>(
    {},
  );
  const [busy, setBusy] = createSignal(false);
  const [actionError, setActionError] = createSignal<string | null>(null);

  createEffect(
    () => slug(),
    (key) => {
      setLoading(true);
      setLoadError(null);
      setNotOwner(false);
      setBook(null);
      setActionError(null);
      if (!key) {
        setLoading(false);
        return;
      }
      void (async () => {
        try {
          const record = await fetchLorebook(key);
          if (!record.isOwner) {
            setNotOwner(true);
            return;
          }
          const langs = record.languages?.length
            ? record.languages
            : [defaultLanguageOf(record.languages)];
          setBook(record);
          setLanguages(langs);
          setTranslations(record.translations ?? {});
        } catch (caught) {
          setLoadError(
            caught instanceof Error
              ? caught.message
              : "Could not load the lorebook.",
          );
        } finally {
          setLoading(false);
        }
      })();
    },
  );

  const defaultLanguage = () => defaultLanguageOf(languages());
  const summaries = createMemo(() => {
    const result: Record<string, string> = {};
    for (const language of languages().slice(1)) {
      result[language] = lorebookLanguageSummary(
        book(),
        translations(),
        language,
      );
    }
    return result;
  });

  const addLanguage = async (language: string) => {
    if (busy()) return;
    setBusy(true);
    setActionError(null);
    const nextLanguages = [...languages(), language];
    const nextTranslations: LorebookTranslations = {
      ...translations(),
      [language]: translations()[language] ?? {},
    };
    try {
      await updateLorebookLocalization(slug(), {
        languages: nextLanguages,
        translations: nextTranslations,
      });
      setLanguages(nextLanguages);
      setTranslations(nextTranslations);
      navigate(
        `/lorebooks/${encodeURIComponent(slug())}/localize/${encodeURIComponent(language)}`,
      );
    } catch (caught) {
      setActionError(
        caught instanceof Error ? caught.message : "Could not add the language.",
      );
    } finally {
      setBusy(false);
    }
  };

  const removeLanguage = async (language: string) => {
    if (busy()) return;
    setBusy(true);
    setActionError(null);
    const nextLanguages = languages().filter((entry) => entry !== language);
    const nextTranslations = { ...translations() };
    delete nextTranslations[language];
    try {
      await updateLorebookLocalization(slug(), {
        languages: nextLanguages,
        translations: nextTranslations,
      });
      setLanguages(nextLanguages);
      setTranslations(nextTranslations);
    } catch (caught) {
      setActionError(
        caught instanceof Error
          ? caught.message
          : "Could not remove the language.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <LocalizeShell
      kind="lorebook"
      slug={slug()}
      title={`Localize ${book()?.name ?? "lorebook"}`}
      description="Choose a language to translate to. Each language opens its own page with the fields to localize."
      loading={loading()}
      error={loadError()}
      notOwner={notOwner()}
    >
      <LanguageChooser
        defaultLanguage={defaultLanguage()}
        languages={languages()}
        summaries={summaries()}
        hrefFor={(language) =>
          `/lorebooks/${encodeURIComponent(slug())}/localize/${encodeURIComponent(language)}`
        }
        onAdd={addLanguage}
        onRemove={removeLanguage}
        busy={busy()}
        error={actionError()}
      />
    </LocalizeShell>
  );
}

/** Per-language lorebook editor at `/lorebooks/:lorebook_id/localize/:language`. */
export function LocalizeLorebookLanguagePage() {
  const params = useParams();
  const slug = () => (params.lorebook_id ?? "").trim();
  const language = () => (params.language ?? "").trim();

  const [loading, setLoading] = createSignal(true);
  const [loadError, setLoadError] = createSignal<string | null>(null);
  const [notOwner, setNotOwner] = createSignal(false);
  const [book, setBook] = createSignal<LorebookRecord | null>(null);
  const [languages, setLanguages] = createSignal<string[]>([]);
  const [translations, setTranslations] = createSignal<LorebookTranslations>(
    {},
  );
  const [saving, setSaving] = createSignal(false);
  const [saveError, setSaveError] = createSignal<string | null>(null);
  const [saved, setSaved] = createSignal(false);
  const [dirty, setDirty] = createSignal(false);
  const unsavedGuard = useUnsavedChangesGuard(() => dirty());

  createEffect(
    () => [slug(), language()] as const,
    ([key, lang]) => {
      setLoading(true);
      setLoadError(null);
      setNotOwner(false);
      setBook(null);
      setSaved(false);
      setSaveError(null);
      setDirty(false);
      if (!key || !lang) {
        setLoading(false);
        return;
      }
      void (async () => {
        try {
          const record = await fetchLorebook(key);
          if (!record.isOwner) {
            setNotOwner(true);
            return;
          }
          const langs = record.languages?.length
            ? record.languages
            : [defaultLanguageOf(record.languages)];
          if (lang === defaultLanguageOf(langs)) {
            setLoadError(
              "That is the default language. Pick another language to localize.",
            );
            return;
          }
          let nextLanguages = langs;
          let nextDirty = false;
          if (!langs.includes(lang)) {
            nextLanguages = [...langs, lang];
            nextDirty = true;
          }
          const nextTranslations: LorebookTranslations = {
            ...(record.translations ?? {}),
          };
          if (!nextTranslations[lang]) {
            nextTranslations[lang] = {};
            nextDirty = true;
          }
          setBook(record);
          setLanguages(nextLanguages);
          setTranslations(nextTranslations);
          setDirty(nextDirty);
        } catch (caught) {
          setLoadError(
            caught instanceof Error
              ? caught.message
              : "Could not load the lorebook.",
          );
        } finally {
          setLoading(false);
        }
      })();
    },
  );

  const defaultLanguage = () => defaultLanguageOf(languages());
  const current = (): LorebookTranslation => translations()[language()] ?? {};

  const updateField = (patch: Partial<LorebookTranslation>) => {
    const lang = language();
    if (!lang) return;
    setTranslations((prev) => ({
      ...prev,
      [lang]: { ...(prev[lang] ?? {}), ...patch },
    }));
    setSaved(false);
    setDirty(true);
  };

  const entryTranslation = (index: number): LorebookEntryTranslation =>
    current().entries?.[String(index)] ?? {};

  const updateEntry = (
    index: number,
    patch: Partial<LorebookEntryTranslation>,
  ) => {
    const lang = language();
    if (!lang) return;
    setTranslations((prev) => {
      const existing = prev[lang] ?? {};
      const entries = { ...(existing.entries ?? {}) };
      const entryKey = String(index);
      entries[entryKey] = { ...(entries[entryKey] ?? {}), ...patch };
      return { ...prev, [lang]: { ...existing, entries } };
    });
    setSaved(false);
    setDirty(true);
  };

  const translate = async (
    text: string,
    context: string,
    options: {
      signal: AbortSignal;
      onDelta: (text: string) => void;
      rich: boolean;
    },
  ) => {
    const lang = language();
    if (!lang) throw new Error("Missing target language.");
    return translateFieldTextStream(
      {
        text,
        from: defaultLanguage(),
        to: lang,
        context: `lorebook ${context}`,
        rich: options.rich,
      },
      { signal: options.signal },
      { onDelta: options.onDelta },
    );
  };

  const parseList = (raw: string) =>
    raw
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);

  const save = async () => {
    setSaving(true);
    setSaveError(null);
    setSaved(false);
    try {
      await updateLorebookLocalization(slug(), {
        languages: languages(),
        translations: translations(),
      });
      setDirty(false);
      setSaved(true);
    } catch (caught) {
      setSaveError(
        caught instanceof Error
          ? caught.message
          : "Could not save the translations.",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <LocalizeShell
        kind="lorebook"
        slug={slug()}
        backHref={`/lorebooks/${encodeURIComponent(slug())}/localize`}
        backLabel="All languages"
        title={`Localize ${book()?.name ?? "lorebook"} — ${language()}`}
        description={`Translate from ${defaultLanguage()} to ${language()}. Empty fields fall back to the default language.`}
        loading={loading()}
        error={loadError()}
        notOwner={notOwner()}
        saving={saving()}
        saveError={saveError()}
        saved={saved()}
        onSave={() => void save()}
      >
        <Show when={!loadError() && !notOwner()}>
          <Card>
            <CardHeader>
              <CardTitle class="text-base">
                {language()} metadata
              </CardTitle>
              <CardDescription>
                Optional localized title, summary, and creator note.
              </CardDescription>
            </CardHeader>
            <CardContent class="space-y-5">
              <TranslateField
                id="localize-lorebook-name"
                label="Name"
                source={book()?.name ?? ""}
                value={current().name ?? ""}
                defaultLanguage={defaultLanguage()}
                targetLanguage={language()}
                onChange={(value) => updateField({ name: value })}
                onTranslate={translate}
              />
              <TranslateField
                id="localize-lorebook-summary"
                label="Summary"
                rich
                source={book()?.summary ?? ""}
                value={current().summary ?? ""}
                defaultLanguage={defaultLanguage()}
                targetLanguage={language()}
                multiline
                rows={3}
                onChange={(value) => updateField({ summary: value })}
                onTranslate={translate}
              />
              <TranslateField
                id="localize-lorebook-creator-note"
                label="Creator's note"
                rich
                source={book()?.creatorNote ?? ""}
                value={current().creatorNote ?? ""}
                defaultLanguage={defaultLanguage()}
                targetLanguage={language()}
                multiline
                rows={3}
                onChange={(value) => updateField({ creatorNote: value })}
                onTranslate={translate}
              />
            </CardContent>
          </Card>

          <For each={book()?.entries ?? []}>
            {(entry, index) => (
              <Card>
                <CardHeader>
                  <CardTitle class="text-base">
                    Entry {index() + 1}: {entry.title}
                  </CardTitle>
                  <CardDescription>
                    Translate the entry content and the keywords that activate
                    it.
                  </CardDescription>
                </CardHeader>
                <CardContent class="space-y-5">
                  <TranslateField
                    id={`localize-entry-title-${index()}`}
                    label="Title"
                    source={entry.title}
                    value={entryTranslation(index()).title ?? ""}
                    defaultLanguage={defaultLanguage()}
                    targetLanguage={language()}
                    onChange={(value) => updateEntry(index(), { title: value })}
                    onTranslate={translate}
                  />
                  <TranslateField
                    id={`localize-entry-content-${index()}`}
                    label="Content"
                    rich
                    source={entry.content}
                    value={entryTranslation(index()).content ?? ""}
                    defaultLanguage={defaultLanguage()}
                    targetLanguage={language()}
                    multiline
                    rows={8}
                    onChange={(value) =>
                      updateEntry(index(), { content: value })
                    }
                    onTranslate={translate}
                  />
                  <TranslateField
                    id={`localize-entry-keywords-${index()}`}
                    label="Keywords (comma-separated)"
                    source={entry.keywords.join(", ")}
                    value={(entryTranslation(index()).keywords ?? []).join(", ")}
                    defaultLanguage={defaultLanguage()}
                    targetLanguage={language()}
                    onChange={(value) =>
                      updateEntry(index(), { keywords: parseList(value) })
                    }
                    onTranslate={translate}
                  />
                  <TranslateField
                    id={`localize-entry-secondary-${index()}`}
                    label="Secondary keywords (comma-separated)"
                    source={entry.secondaryKeywords.join(", ")}
                    value={(
                      entryTranslation(index()).secondaryKeywords ?? []
                    ).join(", ")}
                    defaultLanguage={defaultLanguage()}
                    targetLanguage={language()}
                    onChange={(value) =>
                      updateEntry(index(), {
                        secondaryKeywords: parseList(value),
                      })
                    }
                    onTranslate={translate}
                  />
                </CardContent>
              </Card>
            )}
          </For>
        </Show>
      </LocalizeShell>

      <ConfirmDialog
        open={unsavedGuard.open()}
        onOpenChange={(open) => {
          if (!open) unsavedGuard.keepEditing();
        }}
        title="Discard unsaved translations?"
        description="Your localization changes haven't been saved yet."
        confirmLabel="Discard changes"
        cancelLabel="Keep editing"
        onConfirm={() => unsavedGuard.leave()}
      />
    </>
  );
}
