/**
 * Staff/admin access helpers.
 *
 * `VITE_ADMIN_EMAILS` is a comma-separated allowlist. Until real admin roles
 * and server-side checks exist, an unset allowlist lets any signed-in account
 * open the internal planner so it can be used during development.
 */
export function adminEmails(): string[] {
  const raw = import.meta.env.VITE_ADMIN_EMAILS ?? "";
  return raw
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
}

export function isAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const allowed = adminEmails();
  if (allowed.length === 0) return true;
  return allowed.includes(email.trim().toLowerCase());
}
