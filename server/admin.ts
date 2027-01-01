import { auth } from "./auth.js";
import { json } from "./http.js";

export interface AdminSessionUser {
  id: string;
  name: string;
  email: string;
  username: string | null;
}

/** Comma-separated staff email allowlist; empty means any signed-in account. */
export function adminEmails(): string[] {
  const raw = process.env.ADMIN_EMAILS ?? process.env.VITE_ADMIN_EMAILS ?? "";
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

/** The signed-in account for this request, or null when unauthenticated. */
export async function sessionUser(
  request: Request,
): Promise<AdminSessionUser | null> {
  try {
    const session = await auth.api.getSession({ headers: request.headers });
    const user = session?.user;
    if (!user) return null;
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      username: user.username ?? null,
    };
  } catch {
    return null;
  }
}

export async function isAdminRequest(request: Request): Promise<boolean> {
  const user = await sessionUser(request);
  return Boolean(user && isAdminEmail(user.email));
}

type AdminGuardResult =
  | { ok: true; user: AdminSessionUser }
  | { ok: false; response: Response };

/** Require a signed-in staff account before running an admin handler. */
export async function requireAdmin(
  request: Request,
): Promise<AdminGuardResult> {
  const user = await sessionUser(request);
  if (!user) {
    return {
      ok: false,
      response: json({ error: "Sign in to access admin tools." }, 401),
    };
  }
  if (!isAdminEmail(user.email)) {
    return { ok: false, response: json({ error: "Admin access required." }, 403) };
  }
  return { ok: true, user };
}
