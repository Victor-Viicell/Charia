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

/** Origin of our own UploadThing endpoint (`<origin>/api/uploadthing`). */
const endpointOrigin = (() => {
  try {
    return new URL(url ?? "/api/uploadthing", globalThis.location?.href).origin;
  } catch {
    return null;
  }
})();

/**
 * Attach cookies only to our own API endpoint, even when it lives on another
 * origin (`VITE_UPLOADTHING_URL` for the Tauri build or a split deployment).
 * UploadThing's ingest host replies with `Access-Control-Allow-Origin: *`, and
 * browsers reject a wildcard ACAO when the request uses `credentials:
 * "include"`, so the direct-to-storage upload omits credentials.
 */
function targetsApi(input: RequestInfo | URL): boolean {
  if (!endpointOrigin) return false;
  const raw =
    typeof input === "string"
      ? input
      : input instanceof URL
        ? input.href
        : input.url;
  try {
    return (
      new URL(raw, globalThis.location?.href).origin === endpointOrigin
    );
  } catch {
    return false;
  }
}

const uploader = genUploader<FileRouter>({
  ...(url ? { url } : {}),
  fetch: (input, init) =>
    fetch(input, {
      ...init,
      credentials: targetsApi(input) ? "include" : "omit",
    }),
});

export const uploadFiles = uploader.uploadFiles;
