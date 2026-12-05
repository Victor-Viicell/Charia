import { cn } from "~/lib/utils";
import { SparklesIcon } from "~/components/icons";

export interface BrandProps {
  class?: string;
}

/** Wordmark that always links to the site root. */
export function Brand(props: BrandProps) {
  return (
    <a
      href="/"
      class={cn(
        "group flex items-center gap-2 font-semibold tracking-tight",
        props.class,
      )}
    >
      <span class="bg-primary text-primary-foreground grid size-8 place-items-center rounded-lg shadow-sm transition-transform group-hover:scale-105">
        <SparklesIcon class="size-4" />
      </span>
      <span class="text-base">Charia</span>
    </a>
  );
}
