/**
 * Browser-side client for the reports API (`/api/reports`).
 * Runs same-origin in production and through the Vite proxy in development;
 * `VITE_API_URL` can point at a split origin (the Tauri shell) when needed.
 */
const API_BASE = import.meta.env.VITE_API_URL ?? "";

export type ReportTargetType = "bot" | "lorebook" | "user" | "tag" | "comment";

/** Reasons offered in the report dialog; ids match the server's enum. */
export const REPORT_REASONS = [
  { id: "harassment", label: "Harassment or bullying" },
  { id: "hate", label: "Hateful or abusive content" },
  { id: "sexual", label: "Sexually explicit content" },
  { id: "spam", label: "Spam or scam" },
  { id: "violence", label: "Violence or dangerous content" },
  { id: "impersonation", label: "Impersonation" },
  { id: "other", label: "Something else" },
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number]["id"];

export interface SubmitReportInput {
  targetType: ReportTargetType;
  targetId: string;
  reason: ReportReason;
  details?: string;
}

/** File a moderation report for a bot, lorebook, user, tag or comment. */
export async function submitReport(
  input: SubmitReportInput,
): Promise<{ id: string; duplicate: boolean }> {
  const response = await fetch(`${API_BASE}/api/reports`, {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
  const data = (await response.json().catch(() => null)) as
    | { ok?: boolean; id?: string; duplicate?: boolean; error?: string }
    | null;
  if (!response.ok || !data?.ok) {
    throw new Error(data?.error ?? "Could not send the report. Please try again.");
  }
  return { id: data.id ?? "", duplicate: Boolean(data.duplicate) };
}
