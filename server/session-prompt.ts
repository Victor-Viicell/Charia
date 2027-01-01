import {
  DEFAULT_BEHAVIOR,
  type BehaviorSettings,
} from "../src/lib/behavior.js";
import {
  localizedBotText,
  localizedLorebookEntry,
} from "../src/lib/localization.js";
import { substituteMacros, type MacroContext } from "../src/lib/macros.js";
import { richTextForPrompt } from "../src/lib/plain-text.js";
import {
  behaviorPromptText,
  buildPromptSections,
  type PromptRole,
  type PromptSectionId,
} from "../src/lib/prompt-sections.js";
import type {
  BotSnapshot,
  ChatMessageRow,
  ChatSessionRow,
  LorebookEntryRow,
  LorebookSnapshot,
} from "./db/schema.js";
import { countTokens } from "./tokens.js";

export type { PromptRole };

export interface PromptMessage {
  role: PromptRole;
  content: string;
}

export interface PromptSection {
  identifier: PromptSectionId;
  role: PromptRole;
  content: string;
}

export interface SessionPromptInput {
  session: ChatSessionRow;
  path: ChatMessageRow[];
  persona: {
    name: string;
    /** Name used in chat; `{{user}}` reads this before `name`. */
    inChatName?: string;
    description: string;
  } | null;
  /** Fallback name for the user when no persona is selected. */
  accountName: string;
  memorySummary: string | null;
  /** Pinned messages kept in long-term memory for every request. */
  pinnedMessages?: ChatMessageRow[];
  /** Live lorebooks linked to the session's persona, used alongside the session's own. */
  personaLorebooks?: LorebookSnapshot[];
}

function lorebooksOf(session: ChatSessionRow): LorebookSnapshot[] {
  if (session.lorebookSnapshots?.length) return session.lorebookSnapshots;
  return session.lorebookSnapshot ? [session.lorebookSnapshot] : [];
}

/** Effective definitions after layering session overrides over the snapshot. */
function effectiveBot(session: ChatSessionRow): {
  snapshot: BotSnapshot | null;
  speaker: string;
  description: string;
  scenario: string;
  behavior: BehaviorSettings;
  customInstruction: string;
  postHistoryInstruction: string;
} {
  const snapshot = session.botSnapshot;
  const overrides = session.botOverrides ?? {};
  const language = session.settings?.language ?? null;
  const translations = snapshot?.translations;
  const translatedInChat = localizedBotText(
    translations,
    language,
    "inChatName",
    "",
  );
  const speaker =
    (overrides.inChatName ??
      (translatedInChat || snapshot?.inChatName || snapshot?.name || "Assistant"))
      .trim() || "Assistant";
  return {
    snapshot,
    speaker,
    description:
      overrides.description ??
      localizedBotText(
        translations,
        language,
        "description",
        snapshot?.description ?? "",
      ),
    scenario:
      overrides.scenario ??
      localizedBotText(
        translations,
        language,
        "scenario",
        snapshot?.scenario ?? "",
      ),
    behavior: {
      ...DEFAULT_BEHAVIOR,
      ...(snapshot?.behavior ?? {}),
      ...(overrides.behavior ?? {}),
    } as BehaviorSettings,
    customInstruction:
      overrides.customInstruction ??
      localizedBotText(
        translations,
        language,
        "customInstruction",
        snapshot?.customInstruction ?? "",
      ),
    postHistoryInstruction:
      overrides.postHistoryInstruction ??
      localizedBotText(
        translations,
        language,
        "postHistoryInstruction",
        snapshot?.postHistoryInstruction ?? "",
      ),
  };
}

function keywordMatches(
  entry: LorebookEntryRow,
  keyword: string,
  raw: string,
  lower: string,
): boolean {
  return entry.caseSensitive
    ? raw.includes(keyword)
    : lower.includes(keyword.toLowerCase());
}

function entryMatches(
  entry: LorebookEntryRow,
  raw: string,
  lower: string,
): boolean {
  if (entry.constant) return true;
  const primary = (entry.keywords ?? [])
    .map((keyword) => keyword.trim())
    .filter(Boolean);
  if (primary.length === 0) return false;
  if (!primary.some((keyword) => keywordMatches(entry, keyword, raw, lower))) {
    return false;
  }
  if (!entry.selective) return true;
  const secondary = (entry.secondaryKeywords ?? [])
    .map((keyword) => keyword.trim())
    .filter(Boolean);
  if (secondary.length === 0) return true;
  const matches = secondary.map((keyword) =>
    keywordMatches(entry, keyword, raw, lower),
  );
  return entry.selectiveLogic === "not"
    ? matches.every((matched) => !matched)
    : matches.every(Boolean);
}

/**
 * Activated lorebook entries, scanned over each book's configured scan depth
 * like SillyTavern's World Info: keyword or constant activation, selective
 * secondary keywords, recursive scanning, insertion order, and token budget.
 */
async function worldInfoText(
  session: ChatSessionRow,
  path: ChatMessageRow[],
  personaLorebooks: LorebookSnapshot[] = [],
): Promise<string> {
  const active: { order: number; priority: number; content: string }[] = [];
  const seen = new Set<string>();
  const books: LorebookSnapshot[] = [];
  const seenBooks = new Set<string>();
  for (const book of [...lorebooksOf(session), ...personaLorebooks]) {
    if (book.id) {
      if (seenBooks.has(book.id)) continue;
      seenBooks.add(book.id);
    }
    books.push(book);
  }

  for (const book of books) {
    const scanDepth = Math.max(1, book.scanDepth || 4);
    const budget =
      Number.isFinite(book.tokenBudget) && book.tokenBudget > 0
        ? book.tokenBudget
        : Number.POSITIVE_INFINITY;
    const haystack = path.slice(-scanDepth).map((message) => message.content);
    const language = session.settings?.language ?? null;
    const entries = (book.entries ?? [])
      .map((entry, index) =>
        localizedLorebookEntry(entry, book.translations, language, index),
      )
      .filter(
        (entry) =>
          entry &&
          entry.enabled !== false &&
          Boolean(entry.content?.trim()),
      )
      .sort(
        (a, b) =>
          (a.insertionOrder ?? 0) - (b.insertionOrder ?? 0) ||
          (b.priority ?? 0) - (a.priority ?? 0),
      );

    const activated = new Set<LorebookEntryRow>();
    for (let pass = 0; pass <= entries.length; pass += 1) {
      const raw = haystack.join("\n");
      const lower = raw.toLowerCase();
      let added = false;
      for (const entry of entries) {
        if (activated.has(entry)) continue;
        if (!entryMatches(entry, raw, lower)) continue;
        activated.add(entry);
        added = true;
        if (book.recursive) haystack.push(entry.content);
      }
      if (!added || !book.recursive) break;
    }

    const byPriority = [...entries].sort(
      (a, b) =>
        (b.priority ?? 0) - (a.priority ?? 0) ||
        (a.insertionOrder ?? 0) - (b.insertionOrder ?? 0),
    );
    let used = 0;
    for (const entry of byPriority) {
      if (!activated.has(entry)) continue;
      const content = entry.content.trim();
      if (seen.has(content)) continue;
      const tokens = await countTokens(content);
      if (used + tokens > budget) continue;
      used += tokens;
      seen.add(content);
      active.push({
        order: entry.insertionOrder ?? 0,
        priority: entry.priority ?? 0,
        content,
      });
    }
  }

  active.sort(
    (a, b) => a.order - b.order || b.priority - a.priority,
  );
  return active.map((entry) => entry.content).join("\n\n");
}

/** Build the ordered prompt sections for one character reply request. */
async function buildSessionPromptSections(
  input: SessionPromptInput,
): Promise<PromptSection[]> {
  const { session, path, persona, accountName, memorySummary } = input;
  const bot = effectiveBot(session);
  const userName =
    persona?.inChatName?.trim() || persona?.name?.trim() || accountName;
  const pinnedMemories = (input.pinnedMessages ?? [])
    .filter((message) => message.pinned && message.content.trim())
    .sort(
      (a, b) =>
        a.createdAt.getTime() - b.createdAt.getTime() ||
        a.id.localeCompare(b.id),
    )
    .map((message) => {
      const author = message.role === "user" ? userName : bot.speaker;
      return `${author}: ${richTextForPrompt(message.content)}`;
    })
    .join("\n\n");
  const sections = buildPromptSections({
    speaker: bot.speaker,
    userName,
    description: bot.description,
    scenario: bot.scenario,
    behavior: bot.behavior,
    customInstruction: bot.customInstruction,
    postHistoryInstruction: bot.postHistoryInstruction,
    language: session.settings?.language ?? null,
    persona,
    memorySummary,
    pinnedMemories,
    worldInfo: await worldInfoText(
      session,
      path,
      input.personaLorebooks ?? [],
    ),
  });
  return sections.map((section) => ({
    identifier: section.id,
    role: section.role,
    content: section.content,
  }));
}

export interface SessionPromptParts {
  /** Static prefix: instructions, character card, world state, post-history. */
  staticMessages: PromptMessage[];
  /** Rolling summary block, only present once the session has one. */
  summaryMessage: PromptMessage | null;
  /** Append-only chat history for the active branch. */
  historyMessages: PromptMessage[];
  /**
   * Dynamic keyword-matched lorebook entries. Kept out of the static prefix and
   * injected near the tail (right before the latest user message) so lorebook
   * activations never invalidate the cached history prefix.
   */
  worldInfoMessage: PromptMessage | null;
}

/**
 * Split the ordered prompt into the sawtooth layers: cached static prefix,
 * rolling summary, and append-only chat history.
 */
export async function buildSessionPromptParts(
  input: SessionPromptInput,
): Promise<SessionPromptParts> {
  const sections = await buildSessionPromptSections(input);
  const bot = effectiveBot(input.session);
  const personaName = input.persona
    ? input.persona.inChatName?.trim() || input.persona.name?.trim() || undefined
    : undefined;
  const macros: MacroContext = {
    user: personaName || input.accountName,
    persona: personaName,
    char: bot.speaker,
    description: bot.description,
    scenario: bot.scenario,
    personality: behaviorPromptText(bot.behavior),
  };
  const staticMessages: PromptMessage[] = [];
  let summaryMessage: PromptMessage | null = null;
  let worldInfoMessage: PromptMessage | null = null;
  const historyMessages: PromptMessage[] = [];

  for (const section of sections) {
    if (section.identifier === "chatHistory") {
      if (input.path.length > 0) {
        historyMessages.push({ role: "system", content: "[Start a new Chat]" });
      }
      for (const message of input.path) {
        const role: PromptRole =
          message.role === "user"
            ? "user"
            : message.role === "system"
              ? "system"
              : "assistant";
        const attachmentNote =
          message.attachments && message.attachments.length > 0
            ? `\n\n[Attached: ${message.attachments
                .map((attachment) => attachment.name)
                .join(", ")}]`
            : "";
        historyMessages.push({
          role,
          content: substituteMacros(
            richTextForPrompt(`${message.content}${attachmentNote}`),
            macros,
          ),
        });
      }
      continue;
    }
    const content = section.content.trim();
    if (!content) continue;
    const promptMessage: PromptMessage = {
      role: section.role,
      content: substituteMacros(content, macros),
    };
    if (section.identifier === "summary") {
      summaryMessage = promptMessage;
    } else if (section.identifier === "worldInfoBefore") {
      worldInfoMessage = promptMessage;
    } else {
      staticMessages.push(promptMessage);
    }
  }
  return { staticMessages, summaryMessage, historyMessages, worldInfoMessage };
}

/**
 * Flatten prompt parts into the exact provider message sequence, injecting
 * dynamic world info right before the latest user message (or at the tail when
 * the last message is not from the user).
 */
export function assembleSessionPromptMessages(
  parts: SessionPromptParts,
): PromptMessage[] {
  const messages: PromptMessage[] = [
    ...parts.staticMessages,
    ...(parts.summaryMessage ? [parts.summaryMessage] : []),
    ...parts.historyMessages,
  ];
  if (parts.worldInfoMessage) {
    if (messages.at(-1)?.role === "user") {
      messages.splice(messages.length - 1, 0, parts.worldInfoMessage);
    } else {
      messages.push(parts.worldInfoMessage);
    }
  }
  return messages;
}

/**
 * Flatten sections into chat-completion messages, expanding the chatHistory
 * marker with the active branch's messages (prefixed by the "[Start a new
 * Chat]" marker, as SillyTavern does).
 */
export async function buildSessionPromptMessages(
  input: SessionPromptInput,
): Promise<PromptMessage[]> {
  return assembleSessionPromptMessages(await buildSessionPromptParts(input));
}
