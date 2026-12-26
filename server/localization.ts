import { eq } from "drizzle-orm";
import { z } from "zod";

import {
  botLocalizationSchema,
  lorebookLocalizationSchema,
} from "../src/lib/localization.js";
import { auth } from "./auth.js";
import { db } from "./db/drizzle.js";
import { bots, lorebooks, type GreetingsByLanguage } from "./db/schema.js";
import { json, readJson } from "./http.js";
import { getUserProviderKey } from "./secrets.js";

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
  to: z.string().trim().min(1, "Choose a target language.").max(64),
  /** Optional context, e.g. "lorebook entry" or "greeting". */
  context: z.string().trim().max(200).optional(),
});

/** `POST /api/localize/translate` — AI-translate one field using the reader's provider key. */
export async function translateText(request: Request): Promise<Response> {
  const userId = await currentUserId(request);
  if (!userId) return json({ error: "Sign in to translate fields." }, 401);

  const parsed = translateSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return json(
      { error: parsed.error.issues[0]?.message ?? "Invalid translation request." },
      400,
    );
  }

  const deepseekKey = await getUserProviderKey(userId, "deepseek");
  const openrouterKey = deepseekKey
    ? null
    : await getUserProviderKey(userId, "openrouter");
  const provider = deepseekKey
    ? ("deepseek" as const)
    : openrouterKey
      ? ("openrouter" as const)
      : null;
  const apiKey = deepseekKey ?? openrouterKey;
  if (!provider || !apiKey) {
    return json(
      {
        error:
          "Add a DeepSeek or OpenRouter API key in Secrets to use AI translation.",
      },
      400,
    );
  }

  const { text, from, to, context } = parsed.data;
  const system =
    "You are a precise game/roleplay content translator. " +
    `Translate the user's text ${from ? `from ${from} ` : ""}to ${to}. ` +
    "Preserve formatting, line breaks, markdown headings, lists, and any {{user}}, {{char}}, {{persona}}, or other macros exactly as written. " +
    "Keep names, placeholders, and punctuation style faithful to the source. " +
    (context ? `This text is a ${context}. ` : "") +
    "Return only the translated text with no preamble, notes, or surrounding quotes.";

  const endpoint =
    provider === "deepseek"
      ? "https://api.deepseek.com/chat/completions"
      : "https://openrouter.ai/api/v1/chat/completions";
  const model = provider === "deepseek" ? "deepseek-chat" : "openrouter/auto";
  const headers: Record<string, string> = {
    "content-type": "application/json",
    authorization: `Bearer ${apiKey}`,
  };
  if (provider === "openrouter") {
    headers["HTTP-Referer"] = "https://charia.app";
    headers["X-Title"] = "Charia";
  }

  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model,
        temperature: 0.3,
        max_tokens: 4096,
        messages: [
          { role: "system", content: system },
          { role: "user", content: text },
        ],
      }),
    });
  } catch {
    return json(
      {
        error:
          "Could not reach the AI provider. Check your connection and try again.",
      },
      502,
    );
  }

  const data = (await response.json().catch(() => null)) as {
    choices?: { message?: { content?: unknown } }[];
    error?: { message?: unknown } | string;
    message?: unknown;
  } | null;

  if (!response.ok) {
    const rawError = data?.error;
    const providerMessage =
      typeof rawError === "string"
        ? rawError
        : rawError &&
            typeof rawError === "object" &&
            typeof (rawError as { message?: unknown }).message === "string"
          ? (rawError as { message: string }).message
          : typeof data?.message === "string"
            ? data.message
            : "";
    return json(
      {
        error:
          providerMessage ||
          `The provider rejected the translation (${response.status}).`,
      },
      502,
    );
  }

  const content = data?.choices?.[0]?.message?.content;
  let translated = "";
  if (typeof content === "string") {
    translated = content;
  } else if (Array.isArray(content)) {
    translated = content
      .map((part) =>
        part &&
        typeof part === "object" &&
        typeof (part as { text?: unknown }).text === "string"
          ? (part as { text: string }).text
          : "",
      )
      .join("");
  }
  translated = translated.trim();
  if (!translated) {
    return json({ error: "The provider returned an empty translation." }, 502);
  }
  return json({ text: translated });
}
