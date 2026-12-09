import { cn } from "~/lib/utils";
import { SparklesIcon } from "~/components/icons";

export interface BrandProps {
  class?: string;
  /** Hide the "Charia" wordmark, showing only the logo mark. */
  showName?: boolean;
}

/** Wordmark that always links to the site root. */
export function Brand(props: BrandProps) {
  return (
    <a
      href="/"
      aria-label="Charia home"
      class={cn(
        "group flex items-center gap-2 font-semibold tracking-tight",
        props.class,
      )}
    >
      <span class="bg-primary text-primary-foreground grid size-10 place-items-center rounded-lg shadow-sm transition-transform group-hover:scale-105">
        <SparklesIcon class="size-5" />
      </span>
      <span class={cn("text-base", props.showName === false && "sr-only")}>
        Charia
      </span>
    </a>
  );
}
