import { createSignal } from "solid-js";

import {
  createDeepSeekTokenizer,
  type DeepSeekTokenizer,
  type TokenizerSpec,
} from "~/lib/deepseek-tokenizer";
import tokenizerUrl from "../deepseek_v4_tokenizer/tokenizer.json?url";

/**
 * Loads the full DeepSeek BPE tokenizer lazily (the spec is ~5.5 MB) and
 * exposes a synchronous `countTokens` helper. Until the tokenizer has loaded
 * it falls back to a rough character estimate, then reactive callers update
 * automatically once the `ready` signal flips.
 */

const [ready, setReady] = createSignal(false);

let tokenizer: DeepSeekTokenizer | null = null;
let loading: Promise<void> | null = null;
let lastText = "";
let lastCount = 0;

async function loadTokenizer(): Promise<void> {
  const response = await fetch(tokenizerUrl);
  if (!response.ok) {
    throw new Error(`Tokenizer request failed with ${response.status}`);
  }
  const spec = (await response.json()) as TokenizerSpec;
  tokenizer = createDeepSeekTokenizer(spec);
  setReady(true);
}

export function ensureTokenizer(): Promise<void> {
  if (tokenizer) return Promise.resolve();
  if (!loading) {
    loading = loadTokenizer().catch((error: unknown) => {
      console.error(
        "Failed to load the DeepSeek tokenizer; falling back to an estimate.",
        error,
      );
      loading = null;
    });
  }
  return loading;
}

/** Rough fallback used before the tokenizer spec has loaded. */
export function estimateTokens(text: string): number {
  const trimmed = text.trim();
  return trimmed ? Math.ceil(trimmed.length / 4) : 0;
}

export function tokenizerReady(): boolean {
  return ready();
}

/** Token count for `text`, matching the DeepSeek V4 tokenizer when loaded. */
export function countTokens(text: string): number {
  const loaded = ready();
  if (!loaded) void ensureTokenizer();
  if (!text) return 0;
  if (!loaded || !tokenizer) return estimateTokens(text);
  if (text === lastText) return lastCount;
  const count = tokenizer.count(text);
  lastText = text;
  lastCount = count;
  return count;
}
