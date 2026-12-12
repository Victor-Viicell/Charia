import { handleAuth } from "../../../server/auth-route";

/** Nested endpoints such as `/api/auth/sign-in/social` and `/api/auth/sign-in/email`. */
export default {
  fetch: handleAuth,
};
