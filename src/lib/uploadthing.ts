import { genUploader } from "uploadthing/client";
import type { FileRouter } from "uploadthing/types";

/**
 * Framework-agnostic UploadThing client (the Solid adapter still imports the
 * removed `solid-js/store`). Endpoint slugs are loosely typed so the browser
 * bundle never imports `server/uploadthing.ts`.
 *
 * The URL defaults to `<origin>/api/uploadthing`. Set `VITE_UPLOADTHING_URL`
 * for the Tauri build or a split deployment; otherwise run the API locally
 * with `vercel dev`.
 */
const url = import.meta.env.VITE_UPLOADTHING_URL;

/**
 * Only attach cookies to same-origin requests. UploadThing's ingest host
 * replies with `Access-Control-Allow-Origin: *`, and browsers reject a
 * wildcard ACAO when the request uses `credentials: "include"`. Our own
 * `/api/uploadthing` callback still needs the session cookie, so we include
 * credentials there and omit them for the direct-to-storage upload.
 */
function isSameOrigin(input: RequestInfo | URL): boolean {
  const raw =
    typeof input === "string"
      ? input
      : input instanceof URL
        ? input.href
        : input.url;
  try {
    return new URL(raw, globalThis.location?.href).origin === globalThis.location?.origin;
  } catch {
    return false;
  }
}

const uploader = genUploader<FileRouter>({
  ...(url ? { url } : {}),
  fetch: (input, init) =>
    fetch(input, {
      ...init,
      credentials: isSameOrigin(input) ? "include" : "omit",
    }),
});

export const uploadFiles = uploader.uploadFiles;
