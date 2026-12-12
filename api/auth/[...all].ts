import { handleAuth } from "../../server/auth-route";

/** One-segment Better Auth endpoints: `/api/auth/ok`, `/api/auth/get-session`, … */
export default {
  fetch: handleAuth,
};
