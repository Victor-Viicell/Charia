import { createRouteHandler } from "uploadthing/server";

import { uploadRouter } from "../server/uploadthing";

/**
 * UploadThing's request handler is Web-standard. It runs on the Node.js
 * runtime, which Vercel's `api/` directory uses by default (`vercel.json`
 * handles filesystem routes before the SPA rewrite, so `/api/uploadthing`
 * reaches this file).
 */
const handler = createRouteHandler({ router: uploadRouter });

export default {
  fetch(request: Request): Promise<Response> {
    return handler(request);
  },
};
