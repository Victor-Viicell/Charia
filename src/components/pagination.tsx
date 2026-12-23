import { For, Show, createSignal } from "solid-js";
import { type JSX } from "@solidjs/web";

import { ChevronRightIcon } from "~/components/icons";
import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";

/** Hard cap on how many items a single page may show. */
export const MAX_PAGE_SIZE = 30;

export interface PaginationProps {
  page: number;
  pageCount: number;
  onPageChange: (page: number) => void;
  /** Show the controls even when there is only one page. */
  showSinglePage?: boolean;
  class?: string;
}

interface PageItem {
  key: string;
  page?: number;
}

function clampPage(page: number, pageCount: number): number {
  return Math.min(Math.max(1, Math.floor(page) || 1), Math.max(1, pageCount));
}

/** Page numbers to render: first, last, current ± 1, with ellipses for gaps. */
function buildPageItems(page: number, pageCount: number): PageItem[] {
  const safeCount = Math.max(1, Math.floor(pageCount));
  if (safeCount <= 7) {
    return Array.from({ length: safeCount }, (_, index) => ({
      key: `page-${index + 1}`,
      page: index + 1,
    }));
  }

  const pages = new Set<number>([1, safeCount, page, page - 1, page + 1]);
  if (page <= 3) {
    pages.add(2);
    pages.add(3);
    pages.add(4);
  }
  if (page >= safeCount - 2) {
    pages.add(safeCount - 1);
    pages.add(safeCount - 2);
    pages.add(safeCount - 3);
  }

  const sorted = [...pages]
    .filter((value) => value >= 1 && value <= safeCount)
    .sort((a, b) => a - b);

  const items: PageItem[] = [];
  for (let index = 0; index < sorted.length; index += 1) {
    const value = sorted[index];
    if (index > 0 && value - sorted[index - 1] > 1) {
      items.push({
        key: `ellipsis-${sorted[index - 1]}-${value}`,
      });
    }
    items.push({ key: `page-${value}`, page: value });
  }
  return items;
}

/** `< [numbers] >` pagination controls shared by every list. */
export function Pagination(props: PaginationProps) {
  const pageCount = () => Math.max(1, Math.floor(props.pageCount));
  const current = () => clampPage(props.page, pageCount());

  return (
    <Show when={pageCount() > 1 || props.showSinglePage}>
      <nav
        aria-label="Pagination"
        class={cn(
          "flex flex-wrap items-center justify-center gap-1",
          props.class,
        )}
      >
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Previous page"
          disabled={current() <= 1}
          onClick={() => props.onPageChange(current() - 1)}
        >
          <ChevronRightIcon class="size-4 rotate-180" />
        </Button>

        <For each={buildPageItems(current(), pageCount())}>
          {(item) =>
            item.page === undefined ? (
              <span
                aria-hidden="true"
                class="text-muted-foreground grid size-8 place-items-center text-sm"
              >
                …
              </span>
            ) : (
              <Button
                type="button"
                variant={item.page === current() ? "default" : "ghost"}
                size="icon-sm"
                class="tabular-nums"
                aria-label={`Page ${item.page}`}
                aria-current={item.page === current() ? "page" : undefined}
                onClick={() => {
                  if (item.page !== undefined && item.page !== current()) {
                    props.onPageChange(item.page);
                  }
                }}
              >
                {item.page}
              </Button>
            )
          }
        </For>

        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Next page"
          disabled={current() >= pageCount()}
          onClick={() => props.onPageChange(current() + 1)}
        >
          <ChevronRightIcon class="size-4" />
        </Button>
      </nav>
    </Show>
  );
}

export interface PaginatedListProps<T> {
  items: T[];
  /** Items per page; defaults to and is capped at {@link MAX_PAGE_SIZE}. */
  pageSize?: number;
  /** Controlled current page (1-based). Omit to manage state internally. */
  page?: number;
  onPageChange?: (page: number) => void;
  /** Renders the current page of items. */
  children: (pageItems: T[], page: number) => JSX.Element;
  /** Shown in place of the children when there are no items. */
  empty?: JSX.Element;
  class?: string;
  showSinglePage?: boolean;
}

/**
 * Standard list layout: pagination above the items, the items themselves, and
 * pagination below them. Enforces {@link MAX_PAGE_SIZE} items per page.
 */
export function PaginatedList<T>(props: PaginatedListProps<T>) {
  const [internalPage, setInternalPage] = createSignal(1);

  const pageSize = () =>
    Math.min(
      MAX_PAGE_SIZE,
      Math.max(1, Math.floor(props.pageSize ?? MAX_PAGE_SIZE)),
    );
  const pageCount = () =>
    Math.max(1, Math.ceil(props.items.length / pageSize()));
  const currentPage = () =>
    clampPage(props.page ?? internalPage(), pageCount());
  const pageItems = () => {
    const start = (currentPage() - 1) * pageSize();
    return props.items.slice(start, start + pageSize());
  };

  const changePage = (next: number) => {
    const target = clampPage(next, pageCount());
    props.onPageChange?.(target);
    if (props.page === undefined) setInternalPage(target);
  };

  return (
    <div class={cn("space-y-4", props.class)}>
      <Pagination
        page={currentPage()}
        pageCount={pageCount()}
        onPageChange={changePage}
        showSinglePage={props.showSinglePage}
      />

      <Show
        when={props.items.length > 0}
        fallback={props.empty}
      >
        {props.children(pageItems(), currentPage())}
      </Show>

      <Pagination
        page={currentPage()}
        pageCount={pageCount()}
        onPageChange={changePage}
        showSinglePage={props.showSinglePage}
      />
    </div>
  );
}
