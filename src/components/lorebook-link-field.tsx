import { For, Show, createSignal } from "solid-js";

import { FieldError } from "~/components/form-field";
import { ConfirmDialog } from "~/components/confirm-dialog";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  BookIcon,
  PlusIcon,
  TrashIcon,
} from "~/components/icons";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Spinner } from "~/components/ui/spinner";
import { ApiError, fetchLorebook } from "~/lib/content";
import { isValidContentId, normalizeContentId } from "~/lib/content-id";
import { shouldBlurNsfw } from "~/lib/profile-preferences";
import { cn } from "~/lib/utils";

export interface LinkedLorebook {
  /** Internal id sent to the bot API. */
  id: string;
  /** Public slug shown as the copyable lorebook ID. */
  slug: string;
  name: string;
  avatarUrl: string | null;
  entryCount?: number;
  nsfw?: boolean;
}

export interface LorebookLinkFieldProps {
  value: LinkedLorebook[];
  onChange: (value: LinkedLorebook[]) => void;
  error?: string;
  onEdit?: () => void;
  /** Helper text under the link input. */
  description?: string;
  /** What the linked item belongs to, used in the remove confirmation. */
  removeTarget?: string;
}

/** Ordered linked lorebooks, added one at a time by pasting a public ID. */
export function LorebookLinkField(props: LorebookLinkFieldProps) {
  const [query, setQuery] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  const [lookupError, setLookupError] = createSignal<string | null>(null);
  const [pendingRemove, setPendingRemove] = createSignal<LinkedLorebook | null>(
    null,
  );

  const commit = (next: LinkedLorebook[]) => {
    props.onChange(next);
    props.onEdit?.();
  };

  const link = async () => {
    if (busy()) return;
    const slug = normalizeContentId(query());
    if (!slug) return;
    if (!isValidContentId(slug)) {
      setLookupError("That doesn't look like a valid lorebook ID.");
      return;
    }

    setBusy(true);
    setLookupError(null);
    try {
      const book = await fetchLorebook(slug);
      if (props.value.some((item) => item.id === book.id)) {
        setLookupError("That lorebook is already linked.");
        return;
      }
      commit([
        ...props.value,
        {
          id: book.id,
          slug: book.slug,
          name: book.name,
          avatarUrl: book.avatarUrl,
          entryCount: book.entries?.length ?? 0,
          nsfw: book.nsfw,
        },
      ]);
      setQuery("");
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 404) {
        setLookupError("No lorebook found with that ID.");
      } else {
        setLookupError(
          caught instanceof Error && caught.message
            ? caught.message
            : "Could not look up that lorebook.",
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const remove = (id: string) => {
    commit(props.value.filter((item) => item.id !== id));
    setLookupError(null);
  };

  const move = (index: number, delta: number) => {
    const target = index + delta;
    if (target < 0 || target >= props.value.length) return;
    const next = [...props.value];
    [next[index], next[target]] = [next[target]!, next[index]!];
    commit(next);
  };

  return (
    <div class="space-y-3">
      <div class="flex items-center justify-between gap-2">
        <span class="text-sm font-medium">Lorebooks</span>
        <span class="text-muted-foreground text-xs tabular-nums">
          {props.value.length > 0
            ? `${props.value.length} linked`
            : "Optional"}
        </span>
      </div>

      <Show when={props.value.length > 0}>
        <div class="space-y-2">
          <For each={props.value} keyed={false}>
            {(book, index) => (
              <div class="flex items-center gap-2 rounded-lg border p-2">
                <div class="flex shrink-0 flex-col gap-0.5">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Move lorebook up"
                    disabled={index === 0}
                    onClick={() => move(index, -1)}
                  >
                    <ArrowUpIcon class="size-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Move lorebook down"
                    disabled={index === props.value.length - 1}
                    onClick={() => move(index, 1)}
                  >
                    <ArrowDownIcon class="size-4" />
                  </Button>
                </div>
                <span class="bg-muted text-muted-foreground grid size-10 shrink-0 place-items-center overflow-hidden rounded-lg">
                  <Show
                    when={book().avatarUrl}
                    fallback={<BookIcon class="size-4" />}
                  >
                    {(src) => (
                      <img
                        src={src() ?? ""}
                        alt=""
                        class={cn(
                          "size-full object-cover",
                          shouldBlurNsfw(book().nsfw) && "blur-lg",
                        )}
                      />
                    )}
                  </Show>
                </span>
                <div class="min-w-0 flex-1">
                  <p class="truncate text-sm font-medium">{book().name}</p>
                  <p class="text-muted-foreground truncate text-xs">
                    ID: {book().slug}
                    <Show when={book().entryCount !== undefined}>
                      {" · "}
                      {book().entryCount}{" "}
                      {book().entryCount === 1 ? "entry" : "entries"}
                    </Show>
                  </p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Remove ${book().name}`}
                  title="Remove linked lorebook"
                  onClick={() => setPendingRemove(book())}
                >
                  <TrashIcon class="size-4" />
                </Button>
              </div>
            )}
          </For>
        </div>
      </Show>

      <div class="space-y-2">
        <div class="flex items-center gap-2">
          <Input
            id="bot-lorebook-id"
            value={query()}
            maxlength={240}
            aria-label="Lorebook ID"
            placeholder={
              props.value.length > 0
                ? "Paste another lorebook ID…"
                : "Paste a lorebook ID…"
            }
            onValueChange={(value) => {
              setQuery(value);
              setLookupError(null);
              props.onEdit?.();
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.isComposing) {
                event.preventDefault();
                void link();
              }
            }}
          />
          <Button
            type="button"
            variant="outline"
            disabled={busy() || !query().trim()}
            onClick={() => void link()}
          >
            <Show when={!busy()} fallback={<Spinner class="size-4" />}>
              <PlusIcon class="size-4" />
            </Show>
            Link
          </Button>
        </div>
        <p class="text-muted-foreground text-xs">
          {props.description ??
            "Copy the ID from a lorebook's page or card. You can link your own or a public lorebook, and the order here is the order they are included in."}
        </p>
      </div>

      <FieldError message={lookupError() ?? props.error} />

      <ConfirmDialog
        open={pendingRemove() !== null}
        onOpenChange={(open) => {
          if (!open) setPendingRemove(null);
        }}
        title="Remove this lorebook?"
        description={`“${pendingRemove()?.name ?? "This lorebook"}” will be unlinked from this ${props.removeTarget ?? "bot"}. The lorebook itself is not deleted.`}
        confirmLabel="Remove lorebook"
        busyLabel="Removing…"
        onConfirm={() => {
          const book = pendingRemove();
          if (!book) return;
          remove(book.id);
          setPendingRemove(null);
        }}
      />
    </div>
  );
}
