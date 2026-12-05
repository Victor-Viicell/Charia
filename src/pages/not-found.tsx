import { ArrowLeftIcon, CompassIcon } from "~/components/icons";
import { buttonVariants } from "~/components/ui/button";
import { Card, CardContent } from "~/components/ui/card";

export interface NotFoundPanelProps {
  title?: string;
  description?: string;
  backHref?: string;
  backLabel?: string;
}

/** Inline empty state reused by detail pages and the 404 route. */
export function NotFoundPanel(props: NotFoundPanelProps) {
  return (
    <Card>
      <CardContent class="flex flex-col items-center gap-4 py-16 text-center">
        <span class="bg-muted text-muted-foreground grid size-12 place-items-center rounded-full">
          <CompassIcon class="size-6" />
        </span>
        <div class="space-y-1">
          <h1 class="text-xl font-semibold tracking-tight">
            {props.title ?? "Page not found"}
          </h1>
          <p class="text-muted-foreground max-w-sm text-sm">
            {props.description ??
              "The page you were looking for doesn't exist or may have moved."}
          </p>
        </div>
        <a
          href={props.backHref ?? "/"}
          class={buttonVariants({ variant: "outline" })}
        >
          <ArrowLeftIcon class="size-4" />
          {props.backLabel ?? "Go home"}
        </a>
      </CardContent>
    </Card>
  );
}

export function NotFoundPage() {
  return (
    <div class="mx-auto max-w-xl py-10">
      <NotFoundPanel
        title="404 — Page not found"
        description="That URL doesn't point anywhere on Charia. Check the address or head back to your feed."
        backHref="/"
        backLabel="Back to Charia"
      />
    </div>
  );
}
