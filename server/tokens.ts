import {
  createDeepSeekTokenizer,
  type DeepSeekTokenizer,
  type TokenizerSpec,
} from "../src/lib/deepseek-tokenizer.js";

let tokenizerPromise: Promise<DeepSeekTokenizer> | null = null;

function getTokenizer(): Promise<DeepSeekTokenizer> {
  if (!tokenizerPromise) {
    tokenizerPromise = Bun.file(
      new URL("../src/deepseek_v4_tokenizer/tokenizer.json", import.meta.url),
    )
      .json()
      .then((spec) => createDeepSeekTokenizer(spec as TokenizerSpec));
  }
  return tokenizerPromise;
}

/** DeepSeek V4 token count for server-side summary stats. */
export async function countTokens(text: string): Promise<number> {
  if (!text) return 0;
  const tokenizer = await getTokenizer();
  return tokenizer.count(text);
}
