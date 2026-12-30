/// <reference types="vite/client" />

/** Static asset URL, used for the lazily fetched tokenizer spec. */
declare module "*.json?url" {
  const src: string;
  export default src;
}

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string;
  readonly VITE_SUPABASE_PUBLISHABLE_KEY: string;
  /** Optional absolute UploadThing endpoint, e.g. for the Tauri build. */
  readonly VITE_UPLOADTHING_URL?: string;
  /** Optional absolute Better Auth origin, e.g. for the Tauri build. */
  readonly VITE_AUTH_URL?: string;
  /** Where the Android APK is hosted; defaults to `/charia-android.apk`. */
  readonly VITE_ANDROID_APK_URL?: string;
  /** Comma-separated allowlist of staff emails for internal admin pages. */
  readonly VITE_ADMIN_EMAILS?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
