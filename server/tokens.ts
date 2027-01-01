import { readFile } from "node:fs/promises";

import {
  createDeepSeekTokenizer,
  type DeepSeekTokenizer,
  type TokenizerSpec,
} from "../src/lib/deepseek-tokenizer.js";

let tokenizerPromise: Promise<DeepSeekTokenizer> | null = null;

function getTokenizer(): Promise<DeepSeekTokenizer> {
  if (!tokenizerPromise) {
    // Use node:fs instead of Bun.file so this works on both Bun (local dev)
    // and the Node.js runtime used by Vercel Functions.
    tokenizerPromise = readFile(
      new URL("../src/deepseek_v4_tokenizer/tokenizer.json", import.meta.url),
      "utf8",
    ).then((raw) => createDeepSeekTokenizer(JSON.parse(raw) as TokenizerSpec));
  }
  return tokenizerPromise;
}

/** DeepSeek V4 token count for server-side summary stats. */
export async function countTokens(text: string): Promise<number> {
  if (!text) return 0;
  const tokenizer = await getTokenizer();
  return tokenizer.count(text);
}
