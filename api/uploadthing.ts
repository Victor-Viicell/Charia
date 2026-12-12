import { createRouteHandler } from "uploadthing/server";

import { uploadRouter } from "../server/uploadthing";

/**
 * UploadThing's request handler is Web-standard, so we serve it from a Vercel
 * Edge Function. (`vercel.json` handles filesystem routes before the SPA
 * rewrite, so `/api/uploadthing` reaches this file.)
 */
const handler = createRouteHandler({ router: uploadRouter });

export const config = { runtime: "edge" };

export default function uploadthing(request: Request): Promise<Response> {
  return handler(request);
}
