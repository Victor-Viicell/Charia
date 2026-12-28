import { z } from "zod";

import { greetingsByLanguageSchema } from "./schemas.js";

/** Localized overrides for one bot language (fields without a value fall back to default). */
export const botTranslationSchema = z.object({
  tagline: z.string().max(2000).optional(),
  creatorNote: z.string().max(10000).optional(),
  inChatName: z.string().max(200).optional(),
  description: z.string().optional(),
  scenario: z.string().optional(),
  customInstruction: z.string().max(10000).optional(),
  postHistoryInstruction: z.string().max(10000).optional(),
});
export type BotTranslation = z.infer<typeof botTranslationSchema>;

export const botTranslationsSchema = z.record(
  z.string().trim().min(1).max(64),
  botTranslationSchema,
);
export type BotTranslations = z.infer<typeof botTranslationsSchema>;

/** Localized overrides for one lorebook entry. */
export const lorebookEntryTranslationSchema = z.object({
  title: z.string().max(500).optional(),
  content: z.string().optional(),
  keywords: z.array(z.string().trim().min(1)).max(100).optional(),
  secondaryKeywords: z.array(z.string().trim().min(1)).max(100).optional(),
});
export type LorebookEntryTranslation = z.infer<
  typeof lorebookEntryTranslationSchema
>;

/** Localized overrides for one lorebook language. */
export const lorebookTranslationSchema = z.object({
  name: z.string().max(500).optional(),
  summary: z.string().max(2000).optional(),
  creatorNote: z.string().max(10000).optional(),
  entries: z.record(z.string(), lorebookEntryTranslationSchema).optional(),
});
export type LorebookTranslation = z.infer<typeof lorebookTranslationSchema>;

export const lorebookTranslationsSchema = z.record(
  z.string().trim().min(1).max(64),
  lorebookTranslationSchema,
);
export type LorebookTranslations = z.infer<typeof lorebookTranslationsSchema>;

export const botLocalizationSchema = z.object({
  languages: z.array(z.string().trim().min(1).max(64)).min(1).max(20),
  translations: botTranslationsSchema,
  greetings: greetingsByLanguageSchema.optional(),
});

export const lorebookLocalizationSchema = z.object({
  languages: z.array(z.string().trim().min(1).max(64)).min(1).max(20),
  translations: lorebookTranslationsSchema,
});

/** The language a piece of content was written in first. */
export function defaultLanguageOf(languages: string[] | null | undefined): string {
  const first = languages?.find((language) => language?.trim());
  return first?.trim() ?? "English";
}

function translationFor<T>(
  map: Record<string, T> | null | undefined,
  language: string | null | undefined,
): T | undefined {
  if (!language || !map) return undefined;
  const exact = map[language];
  if (exact) return exact;
  const lower = language.toLowerCase();
  const key = Object.keys(map).find((entry) => entry.toLowerCase() === lower);
  return key ? map[key] : undefined;
}

export function localizedBotText(
  translations: BotTranslations | null | undefined,
  language: string | null | undefined,
  field: keyof BotTranslation,
  fallback: string,
): string {
  const value = translationFor(translations, language)?.[field];
  return typeof value === "string" && value.trim() ? value : fallback;
}

export function localizedLorebookEntry<
  T extends {
    title: string;
    content: string;
    keywords: string[];
    secondaryKeywords: string[];
  },
>(
  entry: T,
  translations: LorebookTranslations | null | undefined,
  language: string | null | undefined,
  index: number,
): T {
  const localized = translationFor(translations, language)?.entries?.[String(index)];
  if (!localized) return entry;
  return {
    ...entry,
    title: localized.title?.trim() ? localized.title : entry.title,
    content: localized.content?.trim() ? localized.content : entry.content,
    keywords: localized.keywords?.length ? localized.keywords : entry.keywords,
    secondaryKeywords: localized.secondaryKeywords?.length
      ? localized.secondaryKeywords
      : entry.secondaryKeywords,
  };
}
