import { downloadBotFile } from "~/lib/bot-file";
import type { BotRecord, LorebookRecord } from "~/lib/content";
import { downloadLorebookFile } from "~/lib/lorebook-file";
import {
  DEFAULT_LOREBOOK_SETTINGS,
  botFormSchema,
  lorebookFormSchema,
  type LorebookEntry,
} from "~/lib/schemas";

/** Resolve a lorebook record's entries, falling back to its legacy body text. */
export function resolvedEntries(book: LorebookRecord): LorebookEntry[] {
  if (book.entries?.length) return book.entries;
  if (!book.body) return [];
  return [
    {
      title: book.name,
      keywords: [],
      secondaryKeywords: [],
      content: book.body,
      enabled: true,
      insertionOrder: 10,
      caseSensitive: false,
      priority: 10,
      selective: false,
      selectiveLogic: "and",
      constant: false,
      probability: 100,
    },
  ];
}

/** Download a stored bot record as a portable `.charia.json` file. */
export function downloadBotRecord(bot: BotRecord): void {
  const languages = bot.languages?.length
    ? bot.languages
    : Object.keys(bot.greetings ?? {}).length
      ? Object.keys(bot.greetings)
      : ["English"];
  const parsed = botFormSchema.safeParse({
    name: bot.name,
    tagline: bot.tagline,
    creatorNote: bot.creatorNote,
    inChatName: bot.inChatName,
    tags: bot.tags,
    languages,
    visibility: bot.visibility,
    anonymous: bot.anonymous,
    nsfw: bot.nsfw,
    description: bot.description,
    scenario: bot.scenario,
    greetings: bot.greetings,
    behavior: bot.behavior,
    customInstruction: bot.customInstruction,
    postHistoryInstruction: bot.postHistoryInstruction ?? "",
  });
  if (parsed.success) downloadBotFile(parsed.data);
}

/** Download a stored lorebook record as a portable `.charia.json` file. */
export function downloadLorebookRecord(book: LorebookRecord): void {
  const parsed = lorebookFormSchema.safeParse({
    name: book.name,
    summary: book.summary,
    creatorNote: book.creatorNote,
    tags: book.tags,
    languages: book.languages?.length ? book.languages : ["English"],
    visibility: book.visibility,
    anonymous: book.anonymous,
    nsfw: book.nsfw,
    settings: book.settings ?? DEFAULT_LOREBOOK_SETTINGS,
    entries: resolvedEntries(book),
  });
  if (parsed.success) downloadLorebookFile(parsed.data);
}
