import { handleApi } from "../server/router.js";

/**
 * The single Vercel Function for the whole API. Vercel only registers static
 * filenames under `api/`, so every `/api/*` path is rewritten here (see
 * `vercel.json`) and `server/router.ts` dispatches on the pathname.
 */
export default {
  fetch(request: Request): Promise<Response> {
    return handleApi(request);
  },
};
