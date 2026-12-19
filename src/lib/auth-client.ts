import { createAuthClient } from "better-auth/client";
import { usernameClient } from "better-auth/client/plugins";

/**
 * Browser-side Better Auth client, framework-agnostic so it works with Solid
 * 2 (the `better-auth/solid` adapter still imports the removed
 * `solid-js/store`). `baseURL` defaults to the current origin's `/api/auth`;
 * set `VITE_AUTH_URL` when the API lives on another origin (the Tauri build).
 */
export const authClient = createAuthClient({
  baseURL: import.meta.env.VITE_AUTH_URL,
  fetchOptions: { credentials: "include" },
  plugins: [usernameClient({ displayUsername: false })],
});
