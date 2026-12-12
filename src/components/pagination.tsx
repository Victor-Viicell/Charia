import { Show } from "solid-js";

import { ChevronRightIcon } from "~/components/icons";
import { Button } from "~/components/ui/button";

export interface PaginationProps {
  page: number;
  pageCount: number;
  onPageChange: (page: number) => void;
}

/** Prev/next footer shared by the browse feeds. Hidden with a single page. */
export function Pagination(props: PaginationProps) {
  return (
    <Show when={props.pageCount > 1}>
      <div class="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        <p class="text-muted-foreground text-sm">
          Page <span class="text-foreground font-medium">{props.page}</span> of{" "}
          {props.pageCount}
        </p>
        <div class="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={props.page === 1}
            onClick={() => props.onPageChange(Math.max(1, props.page - 1))}
          >
            <ChevronRightIcon class="size-4 rotate-180" />
            Previous
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={props.page === props.pageCount}
            onClick={() =>
              props.onPageChange(Math.min(props.pageCount, props.page + 1))
            }
          >
            Next
            <ChevronRightIcon class="size-4" />
          </Button>
        </div>
      </div>
    </Show>
  );
}
