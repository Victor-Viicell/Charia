/**
 * Bots and lorebooks use their URL slug as the public, copyable ID.
 * These helpers accept a raw slug, a path like `/lorebooks/my-world`, or a
 * full pasted URL and reduce it to the slug.
 */
export function normalizeContentId(input: string): string {
  let candidate = input.trim();
  if (!candidate) return "";

  if (/^https?:\/\//i.test(candidate)) {
    try {
      candidate = new URL(candidate).pathname;
    } catch {
      // Leave malformed input to the validation step.
    }
  }

  candidate = candidate.split("?")[0]?.split("#")[0] ?? candidate;
  const segments = candidate.split("/").filter(Boolean);
  if (segments.length > 0) {
    candidate = segments[segments.length - 1]!;
  }

  try {
    candidate = decodeURIComponent(candidate);
  } catch {
    // Keep the raw segment when it is not valid percent-encoding.
  }
  return candidate.trim().toLowerCase();
}

const CONTENT_ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/;

export function isValidContentId(value: string): boolean {
  return CONTENT_ID_PATTERN.test(value);
}
