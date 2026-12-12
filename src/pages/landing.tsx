import markUrl from "~/assets/Asset-3charia-logo.svg";
import { buttonVariants } from "~/components/ui/button";
import { cn } from "~/lib/utils";

/**
 * Android build. Drop the APK at `public/charia-android.apk`, or point
 * `VITE_ANDROID_APK_URL` at wherever the build is hosted.
 */
const ANDROID_APK_URL =
  import.meta.env.VITE_ANDROID_APK_URL ?? "/charia-android.apk";

/** Signed-out marketing page shown at the site root. */
export function LandingPage() {
  return (
    <section class="mx-auto flex max-w-xl flex-col items-center px-4 py-16 text-center sm:py-24">
      <div class="relative">
        <div
          aria-hidden="true"
          class="bg-primary/30 absolute inset-0 rounded-full blur-2xl"
        />
        <div class="from-primary/70 via-primary/20 relative rounded-full bg-gradient-to-br to-transparent p-[3px]">
          <img src={markUrl} alt="" class="size-32 rounded-full sm:size-40" />
        </div>
      </div>

      <h1 class="mt-10 max-w-md text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
        Stories worth <span class="text-primary">talking to.</span>
      </h1>

      <a
        href="/login"
        class={cn(buttonVariants({ size: "lg" }), "mt-8 px-6")}
      >
        Get started
      </a>

      <div class="mt-6 flex flex-col items-center gap-1.5 text-sm">
        <a
          href="/search"
          class="text-muted-foreground hover:text-foreground underline underline-offset-4"
        >
          Search without login &gt;&gt;
        </a>
        <a
          href={ANDROID_APK_URL}
          download
          class="text-muted-foreground hover:text-foreground underline underline-offset-4"
        >
          Download for Android &gt;&gt;
        </a>
      </div>
    </section>
  );
}
