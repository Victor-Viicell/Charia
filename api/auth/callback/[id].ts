import { handleAuth } from "../../../server/auth-route";

/** OAuth callbacks: `/api/auth/callback/{google|discord|github}`. */
export default {
  fetch: handleAuth,
};
