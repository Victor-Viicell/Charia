/**
 * Byte-level BPE tokenizer for the DeepSeek V4 tokenizer files in
 * `src/deepseek_v4_tokenizer/`. Mirrors the HuggingFace `tokenizer.json`
 * pipeline: special-token splitting, the regex pre-tokenizer splits, and
 * byte-level BPE merges. Runs in the browser and in Bun/Node without any
 * native dependencies.
 */

interface AddedToken {
  id: number;
  content: string;
  special?: boolean;
}

export interface TokenizerSpec {
  added_tokens?: AddedToken[];
  model: {
    vocab: Record<string, number>;
    merges: string[];
  };
}

export interface DeepSeekTokenizer {
  encode(text: string): number[];
  decode(ids: number[]): string;
  count(text: string): number;
}

const PRE_SPLIT_PATTERNS: RegExp[] = [
  /\p{N}{1,3}/gu,
  /[一-龥぀-ゟ゠-ヿ]+/gu,
  /[!"#$%&'()*+,\-./:;<=>?@\[\\\]^_`{|}~][A-Za-z]+|[^\r\n\p{L}\p{P}\p{S}]?[\p{L}\p{M}]+| ?[\p{P}\p{S}]+[\r\n]*|\s*[\r\n]+|\s+(?!\S)|\s+/gu,
];

const PLACEHOLDER_TOKEN = /^<｜place▁holder▁no▁\d+｜>$/;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildByteMap(): { encode: string[]; decode: Map<string, number> } {
  const bytes: number[] = [];
  for (let b = 33; b <= 126; b += 1) bytes.push(b);
  for (let b = 161; b <= 172; b += 1) bytes.push(b);
  for (let b = 174; b <= 255; b += 1) bytes.push(b);

  const present = new Set(bytes);
  const codepoints = [...bytes];
  let next = 0;
  for (let b = 0; b < 256; b += 1) {
    if (!present.has(b)) {
      bytes.push(b);
      codepoints.push(256 + next);
      next += 1;
    }
  }

  const encode = new Array<string>(256);
  const decode = new Map<string, number>();
  for (let i = 0; i < bytes.length; i += 1) {
    const char = String.fromCharCode(codepoints[i]);
    encode[bytes[i]] = char;
    decode.set(char, bytes[i]);
  }
  return { encode, decode };
}

function splitIsolated(text: string, pattern: RegExp): string[] {
  const pieces: string[] = [];
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    const index = match.index ?? 0;
    if (index > last) pieces.push(text.slice(last, index));
    if (match[0].length > 0) pieces.push(match[0]);
    last = index + match[0].length;
  }
  if (last < text.length) pieces.push(text.slice(last));
  return pieces;
}

export function createDeepSeekTokenizer(
  spec: TokenizerSpec,
): DeepSeekTokenizer {
  const { model } = spec;
  const byteMap = buildByteMap();
  const utf8Encoder = new TextEncoder();
  const utf8Decoder = new TextDecoder();

  const vocab = new Map<string, number>();
  for (const [token, id] of Object.entries(model.vocab)) {
    vocab.set(token, id);
  }

  const ranks = new Map<string, number>();
  for (let index = 0; index < model.merges.length; index += 1) {
    const merge = model.merges[index];
    const space = merge.indexOf(" ");
    if (space <= 0) continue;
    ranks.set(
      `${merge.slice(0, space)}\u0000${merge.slice(space + 1)}`,
      index,
    );
  }

  const addedById = new Map<number, string>();
  const addedByContent = new Map<string, number>();
  const specialContents: string[] = [];
  for (const token of spec.added_tokens ?? []) {
    addedById.set(token.id, token.content);
    addedByContent.set(token.content, token.id);
    if (!PLACEHOLDER_TOKEN.test(token.content)) {
      specialContents.push(token.content);
    }
  }
  specialContents.sort((a, b) => b.length - a.length);
  const specialPattern =
    specialContents.length > 0
      ? new RegExp(
          specialContents.map((content) => escapeRegExp(content)).join("|"),
          "gu",
        )
      : undefined;

  const cache = new Map<string, string[]>();
  const MAX_CACHE = 20_000;

  const bpe = (encoded: string): string[] => {
    const cached = cache.get(encoded);
    if (cached) return cached;

    let symbols = Array.from(encoded);
    if (symbols.length > 1) {
      while (symbols.length > 1) {
        let bestRank = Number.POSITIVE_INFINITY;
        let bestIndex = -1;
        for (let i = 0; i < symbols.length - 1; i += 1) {
          const rank = ranks.get(`${symbols[i]}\u0000${symbols[i + 1]}`);
          if (rank !== undefined && rank < bestRank) {
            bestRank = rank;
            bestIndex = i;
          }
        }
        if (bestIndex === -1) break;

        const first = symbols[bestIndex];
        const second = symbols[bestIndex + 1];
        const merged = first + second;
        const next: string[] = [];
        for (let i = 0; i < symbols.length; ) {
          if (
            i < symbols.length - 1 &&
            symbols[i] === first &&
            symbols[i + 1] === second
          ) {
            next.push(merged);
            i += 2;
          } else {
            next.push(symbols[i]);
            i += 1;
          }
        }
        symbols = next;
      }
    }

    if (cache.size >= MAX_CACHE) cache.clear();
    cache.set(encoded, symbols);
    return symbols;
  };

  const encodePlain = (text: string): number[] => {
    if (!text) return [];
    let pieces = [text];
    for (const pattern of PRE_SPLIT_PATTERNS) {
      const next: string[] = [];
      for (const piece of pieces) {
        if (piece) next.push(...splitIsolated(piece, pattern));
      }
      pieces = next;
    }

    const ids: number[] = [];
    for (const piece of pieces) {
      const bytes = utf8Encoder.encode(piece);
      let encoded = "";
      for (let i = 0; i < bytes.length; i += 1) {
        encoded += byteMap.encode[bytes[i]];
      }
      for (const symbol of bpe(encoded)) {
        const id = vocab.get(symbol);
        if (id !== undefined) {
          ids.push(id);
        } else {
          // Unknown bytes are extremely rare; fall back to byte-level pieces.
          for (const char of Array.from(symbol)) {
            const charId = vocab.get(char);
            if (charId !== undefined) ids.push(charId);
          }
        }
      }
    }
    return ids;
  };

  const encode = (text: string): number[] => {
    if (!text) return [];
    if (!specialPattern) return encodePlain(text);

    const ids: number[] = [];
    let last = 0;
    for (const match of text.matchAll(specialPattern)) {
      const index = match.index ?? 0;
      if (index > last) ids.push(...encodePlain(text.slice(last, index)));
      const id = addedByContent.get(match[0]);
      if (id !== undefined) ids.push(id);
      last = index + match[0].length;
    }
    if (last < text.length) ids.push(...encodePlain(text.slice(last)));
    return ids;
  };

  const decode = (ids: number[]): string => {
    const idToToken = new Map<number, string>();
    for (const [token, id] of vocab) idToToken.set(id, token);

    const chunks: string[] = [];
    let pending: number[] = [];
    const flush = () => {
      if (pending.length === 0) return;
      chunks.push(utf8Decoder.decode(new Uint8Array(pending)));
      pending = [];
    };

    for (const id of ids) {
      const special = addedById.get(id);
      if (special !== undefined && !vocab.has(special)) {
        flush();
        chunks.push(special);
        continue;
      }
      const token = idToToken.get(id);
      if (token === undefined) continue;
      for (const char of Array.from(token)) {
        const byte = byteMap.decode.get(char);
        if (byte !== undefined) pending.push(byte);
      }
    }
    flush();
    return chunks.join("");
  };

  return {
    encode,
    decode,
    count: (text: string) => (text ? encode(text).length : 0),
  };
}
