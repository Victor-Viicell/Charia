import { and, eq } from "drizzle-orm";
import { z } from "zod";

import {
  botLocalizationSchema,
  lorebookLocalizationSchema,
} from "../src/lib/localization.js";
import { bannedGate } from "./account-status.js";
import { auth } from "./auth.js";
import { db } from "./db/drizzle.js";
import {
  bots,
  lorebooks,
  translators,
  type GreetingsByLanguage,
} from "./db/schema.js";
import { json, readJson } from "./http.js";
import { readByokRequest } from "./byok.js";
import { chargeInkFromRawUsage, getInkStateForUser } from "./ink.js";
import { getUserProviderKey } from "./secrets.js";
import {
  requestChatCompletion,
  requestChatCompletionStream,
} from "./sessions.js";
import { sseResponse } from "./sse.js";
import { countTokens } from "./tokens.js";

async function currentUserId(request: Request): Promise<string | null> {
  const session = await auth.api.getSession({ headers: request.headers });
  return session?.user?.id ?? null;
}

function cleanLanguages(languages: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of languages) {
    const value = raw.trim();
    if (!value || seen.has(value)) continue;
    seen.add(value);
    result.push(value);
    if (result.length >= 20) break;
  }
  return result;
}

/** `PATCH /api/bots/:slug/localization` — save a bot's translation overrides. */
export async function updateBotLocalization(
  request: Request,
  slug: string,
): Promise<Response> {
  const userId = await currentUserId(request);
  if (!userId) return json({ error: "Sign in to localize your bot." }, 401);

  const [bot] = await db
    .select()
    .from(bots)
    .where(eq(bots.slug, slug))
    .limit(1);
  if (!bot) return json({ error: "Bot not found." }, 404);
  if (bot.ownerId !== userId) {
    return json({ error: "You can only localize your own bots." }, 403);
  }

  const parsed = botLocalizationSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return json(
      {
        error: parsed.error.issues[0]?.message ?? "Invalid localization.",
        issues: parsed.error.issues,
      },
      400,
    );
  }

  const languages = cleanLanguages(parsed.data.languages);
  const allowed = new Set(languages);
  const translations = Object.fromEntries(
    Object.entries(parsed.data.translations).filter(([language]) =>
      allowed.has(language),
    ),
  );
  const greetings = parsed.data.greetings
    ? (Object.fromEntries(
        Object.entries(parsed.data.greetings).filter(([language]) =>
          allowed.has(language),
        ),
      ) as GreetingsByLanguage)
    : undefined;

  await db
    .update(bots)
    .set({
      languages,
      translations,
      ...(greetings ? { greetings } : {}),
      updatedAt: new Date(),
    })
    .where(eq(bots.id, bot.id));

  return json({ ok: true });
}

/** `PATCH /api/lorebooks/:slug/localization` — save a lorebook's translation overrides. */
export async function updateLorebookLocalization(
  request: Request,
  slug: string,
): Promise<Response> {
  const userId = await currentUserId(request);
  if (!userId) return json({ error: "Sign in to localize your lorebook." }, 401);

  const [book] = await db
    .select()
    .from(lorebooks)
    .where(eq(lorebooks.slug, slug))
    .limit(1);
  if (!book) return json({ error: "Lorebook not found." }, 404);
  if (book.ownerId !== userId) {
    return json({ error: "You can only localize your own lorebooks." }, 403);
  }

  const parsed = lorebookLocalizationSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return json(
      {
        error: parsed.error.issues[0]?.message ?? "Invalid localization.",
        issues: parsed.error.issues,
      },
      400,
    );
  }

  const languages = cleanLanguages(parsed.data.languages);
  const allowed = new Set(languages);
  const translations = Object.fromEntries(
    Object.entries(parsed.data.translations).filter(([language]) =>
      allowed.has(language),
    ),
  );

  await db
    .update(lorebooks)
    .set({ languages, translations, updatedAt: new Date() })
    .where(eq(lorebooks.id, book.id));

  return json({ ok: true });
}

const translateSchema = z.object({
  text: z.string().min(1, "Nothing to translate.").max(20_000),
  from: z.string().trim().max(64).optional(),
  to: z.string().trim().max(64).optional(),
  /** Saved translator whose style/instructions rewrite the text instead. */
  translatorId: z.string().trim().max(120).optional(),
  /** Optional context, e.g. "lorebook entry" or "greeting". */
  context: z.string().trim().max(200).optional(),
  /** Whether the field is rendered as rich text, so markup must be preserved. */
  rich: z.boolean().optional(),
});

const PROTECTED_RICH =
  /<style\b[^>]*>[\s\S]*?<\/style\s*>|<!--[\s\S]*?-->|```[\s\S]*?```|`[^`\n]+`|<[^>]+>|\{\{[^}]+\}\}|https?:\/\/[^\s<>"')]+/gi;
const PROTECTED_PLAIN = /\{\{[^}]+\}\}|https?:\/\/[^\s<>"')]+/gi;

/**
 * Replaces protected markup, code, macros, and URLs with stable tokens so the
 * model translates only the human-readable text and formatting survives.
 */
function protectMarkup(
  text: string,
  rich: boolean,
): {
  text: string;
  tokens: string[];
  restore: (value: string) => string;
} {
  const tokens: string[] = [];
  const protectedText = text.replace(rich ? PROTECTED_RICH : PROTECTED_PLAIN, (match) => {
    const index = tokens.length;
    tokens.push(match);
    return `⟦${index}⟧`;
  });
  return {
    text: protectedText,
    tokens,
    restore: (value) =>
      value.replace(/⟦\s*(\d+)\s*⟧/g, (match, index: string) => {
        const original = tokens[Number(index)];
        return original ?? match;
      }),
  };
}

/** Restores markup tokens from a streaming response without splitting tokens. */
function createMarkupStreamRestorer(tokens: string[]): {
  push: (chunk: string) => string;
  flush: () => string;
} {
  let pending = "";
  const restore = (value: string) =>
    value.replace(/⟦\s*(\d+)\s*⟧/g, (match, index: string) => {
      const original = tokens[Number(index)];
      return original ?? match;
    });
  return {
    push(chunk) {
      pending += chunk;
      const open = pending.lastIndexOf("⟦");
      if (open >= 0 && pending.indexOf("⟧", open) < 0) {
        const ready = pending.slice(0, open);
        pending = pending.slice(open);
        return restore(ready);
      }
      const ready = pending;
      pending = "";
      return restore(ready);
    },
    flush() {
      const ready = pending;
      pending = "";
      return restore(ready);
    },
  };
}

/** `POST /api/localize/translate` — AI-translate one field using the reader's provider key. */
export async function translateText(request: Request): Promise<Response> {
  const userId = await currentUserId(request);
  if (!userId) return json({ error: "Sign in to translate fields." }, 401);
  const banned = await bannedGate(userId);
  if (banned) return banned;

  const parsed = translateSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return json(
      { error: parsed.error.issues[0]?.message ?? "Invalid translation request." },
      400,
    );
  }

  const byok = readByokRequest(request);
  let provider: "deepseek" | "openrouter" | null = null;
  let apiKey: string | null = null;
  let byokActive = false;
  if (byok) {
    provider = byok.provider;
    apiKey = byok.key;
    byokActive = true;
  } else {
    const deepseekKey = await getUserProviderKey(userId, "deepseek");
    const openrouterKey = deepseekKey
      ? null
      : await getUserProviderKey(userId, "openrouter");
    provider = deepseekKey
      ? "deepseek"
      : openrouterKey
        ? "openrouter"
        : null;
    apiKey = deepseekKey ?? openrouterKey;
  }
  if (!provider || !apiKey) {
    return json(
      {
        error:
          "AI providers are not configured. Add a BYOK key in Settings or try again later.",
      },
      400,
    );
  }

  const { text, from, to, context, translatorId } = parsed.data;
  let translator: { name: string; instructions: string } | null = null;
  if (translatorId) {
    const [row] = await db
      .select({ name: translators.name, instructions: translators.instructions })
      .from(translators)
      .where(
        and(eq(translators.id, translatorId), eq(translators.userId, userId)),
      )
      .limit(1);
    if (!row) return json({ error: "Translator not found." }, 404);
    translator = row;
  }
  if (!translator && !to) {
    return json({ error: "Choose a target language." }, 400);
  }

  const rich = parsed.data.rich ?? true;
  const input = protectMarkup(text, rich);
  const protectedTextRules = rich
    ? "Tokens like ⟦0⟧ stand for protected markup — HTML tags, style blocks and CSS, code, links, images, and macros such as {{user}}. " +
      "Keep every ⟦n⟧ token exactly as written and in the same place; never translate, reorder, or remove it. "
    : "Tokens like ⟦0⟧ stand for protected macros or links. " +
      "Keep every ⟦n⟧ token exactly as written; never translate, reorder, or remove it. ";
  const system = translator
    ? "You are the user's message translator for a roleplay chat. " +
      "The user gives you a short feel; you expand it into a rewrite and output the rewritten message. " +
      `Style name: ${translator.name}. ` +
      (translator.instructions.trim()
        ? `Requested feel: ${translator.instructions.trim()}. `
        : "") +
      "Guide: interpret the style name and requested feel yourself — adopt its vocabulary, accent, speech rhythm, tone, and gimmicks consistently. " +
      "Keep the message's meaning, intent, and details intact unless the style itself calls for a twist. " +
      "The result should read as a natural chat message in that style, not as an explanation. " +
      protectedTextRules +
      (rich
        ? "Rewrite only the human-readable text around them, preserving Markdown formatting, line breaks, headings, lists, blockquotes, emphasis, and punctuation style. "
        : "Rewrite only the human-readable text, preserving line breaks and punctuation style. ") +
      "Return only the rewritten message with no preamble, notes, or surrounding quotes."
    : "You are a precise game/roleplay content translator. " +
      `Translate the user's text ${from ? `from ${from} ` : ""}to ${to}. ` +
      protectedTextRules +
      (rich
        ? "Translate only the human-readable text around them, preserving Markdown formatting, line breaks, headings, lists, blockquotes, emphasis, and punctuation style. "
        : "Translate only the human-readable text, preserving line breaks and punctuation style. ") +
      "Keep names and placeholders faithful to the source. " +
      (context ? `This text is a ${context}. ` : "") +
      "Return only the translated text with no preamble, notes, or surrounding quotes.";

  const translationPromptTokens =
    (await countTokens(system)) + (await countTokens(input.text)) + 8;

  if (new URL(request.url).searchParams.get("stream") === "1") {
    return sseResponse(request, async (send, signal) => {
      const streamRestore = createMarkupStreamRestorer(input.tokens);
      const result = await requestChatCompletionStream(
        provider,
        apiKey,
        [
          { role: "system", content: system },
          { role: "user", content: input.text },
        ],
        {
          temperature: 0.3,
          maxTokens: 4096,
          signal,
          userId,
          onDelta: (chunk) => {
            const ready = streamRestore.push(chunk);
            if (ready) send("delta", { text: ready });
          },
        },
      );
      if (
        !byokActive &&
        (result.usage || result.text.trim() || (result.aborted && !result.error))
      ) {
        await chargeInkFromRawUsage(userId, result.usage, {
          promptTokens: translationPromptTokens,
          completionTokens: result.usage
            ? 0
            : await countTokens(result.text.trim()),
        });
      }
      if (result.aborted) return;
      const tail = streamRestore.flush();
      if (tail) send("delta", { text: tail });
      if (result.error && !result.text) {
        send("error", { error: result.error });
        return;
      }
      const ink = await getInkStateForUser(userId).catch(() => null);
      send("done", {
        text: input.restore(result.text.trim()),
        ...(ink ? { ink } : {}),
      });
    });
  }

  const result = await requestChatCompletion(
    provider,
    apiKey,
    [
      { role: "system", content: system },
      { role: "user", content: input.text },
    ],
    { temperature: 0.3, maxTokens: 4096, userId },
  );
  if ("error" in result) {
    return json({ error: result.error }, 502);
  }

  const translated = input.restore(result.text.trim());
  if (!translated) {
    return json({ error: "The provider returned an empty translation." }, 502);
  }
  if (!byokActive) {
    await chargeInkFromRawUsage(userId, result.usage, {
      promptTokens: translationPromptTokens,
      completionTokens: result.usage ? 0 : await countTokens(translated),
    });
  }
  const ink = await getInkStateForUser(userId).catch(() => null);
  return json({ text: translated, ...(ink ? { ink } : {}) });
}
