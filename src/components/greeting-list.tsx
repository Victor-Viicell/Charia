import { For, Show, createSignal } from "solid-js";

import { ConfirmDialog } from "~/components/confirm-dialog";
import { FieldError } from "~/components/form-field";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  PlusIcon,
  StarIcon,
  TrashIcon,
} from "~/components/icons";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Textarea } from "~/components/ui/textarea";
import { countTokens } from "~/lib/tokenizer";
import { cn } from "~/lib/utils";

/** A greeting while it is being edited in the form. */
export interface GreetingDraft {
  /** Stable key so reordering keeps the right textarea focused. */
  id: string;
  text: string;
  label: string;
}

let greetingSeq = 0;

/** Build an empty greeting with a stable local id. */
export function createGreetingDraft(): GreetingDraft {
  greetingSeq += 1;
  return { id: `greeting-${greetingSeq}`, text: "", label: "" };
}

/** Display name for a greeting: its label, or "Greeting N" as a fallback. */
export function greetingTitle(greeting: GreetingDraft, index: number): string {
  const label = greeting.label.trim();
  return label || `Greeting ${index + 1}`;
}

export interface GreetingListProps {
  value: GreetingDraft[];
  /** Id of the greeting shown first when a chat opens. */
  defaultId: string;
  onChange: (next: GreetingDraft[]) => void;
  onDefaultChange: (id: string) => void;
  error?: string;
  /** Called alongside edits so the page can clear a stale error. */
  onEdit?: () => void;
}

/**
 * Ordered repeater for a bot's opening messages. The order here is the order
 * readers cycle through in chat, and one is marked as the default.
 */
export function GreetingList(props: GreetingListProps) {
  const [pendingDelete, setPendingDelete] = createSignal<GreetingDraft | null>(
    null,
  );

  const update = (id: string, patch: Partial<GreetingDraft>) => {
    props.onChange(
      props.value.map((greeting) =>
        greeting.id === id ? { ...greeting, ...patch } : greeting,
      ),
    );
    props.onEdit?.();
  };

  const add = () => {
    props.onChange([...props.value, createGreetingDraft()]);
    props.onEdit?.();
  };

  const remove = (id: string) => {
    if (props.value.length <= 1) return;
    const next = props.value.filter((greeting) => greeting.id !== id);
    props.onChange(next);
    if (props.defaultId === id) props.onDefaultChange(next[0].id);
    props.onEdit?.();
  };

  const move = (index: number, delta: number) => {
    const target = index + delta;
    if (target < 0 || target >= props.value.length) return;
    const next = [...props.value];
    [next[index], next[target]] = [next[target], next[index]];
    props.onChange(next);
    props.onEdit?.();
  };

  return (
    <div class="space-y-3">
      <div class="space-y-1">
        <div class="flex items-center justify-between gap-2">
          <span class="text-sm font-medium">Greetings</span>
          <span class="text-muted-foreground text-xs">
            {props.value.length}
          </span>
        </div>
        <p class="text-muted-foreground text-xs">
          The first message a chat can open with. Readers cycle through them in
          this order.
        </p>
      </div>

      <div class="space-y-3">
        <For each={props.value} keyed={false}>
          {(greeting, index) => {
            const isDefault = () => props.defaultId === greeting().id;
            return (
              <div
                class={cn(
                  "space-y-3 rounded-lg border p-3 transition-colors",
                  isDefault() && "border-primary/50 bg-primary/5",
                )}
              >
                <div class="flex items-center gap-2">
                  <span class="bg-muted text-muted-foreground grid size-6 shrink-0 place-items-center rounded-md text-xs font-medium tabular-nums">
                    {index + 1}
                  </span>
                  <span class="min-w-0 flex-1 truncate text-sm font-medium">
                    {greetingTitle(greeting(), index)}
                  </span>
                  <Show when={isDefault()}>
                    <span class="text-primary text-xs font-medium">Default</span>
                  </Show>
                  <div class="flex items-center gap-0.5">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Move greeting up"
                      disabled={index === 0}
                      onClick={() => move(index, -1)}
                    >
                      <ArrowUpIcon />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Move greeting down"
                      disabled={index === props.value.length - 1}
                      onClick={() => move(index, 1)}
                    >
                      <ArrowDownIcon />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Set as default greeting"
                      aria-pressed={isDefault() ? "true" : "false"}
                      onClick={() => props.onDefaultChange(greeting().id)}
                    >
                      <StarIcon
                        class={cn(
                          "size-4",
                          isDefault() && "fill-current text-primary",
                        )}
                      />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Delete greeting"
                      disabled={props.value.length <= 1}
                      onClick={() => setPendingDelete(greeting())}
                    >
                      <TrashIcon />
                    </Button>
                  </div>
                </div>

                <Textarea
                  value={greeting().text}
                  rows={4}
                  maxlength={1000}
                  aria-label={`Greeting ${index + 1} text`}
                  placeholder="Write the opening line of the conversation…"
                  onInput={(event) =>
                    update(greeting().id, { text: event.currentTarget.value })
                  }
                />

                <div class="flex flex-wrap items-center justify-between gap-2">
                  <Input
                    value={greeting().label}
                    maxlength={30}
                    class="max-w-xs"
                    aria-label={`Greeting ${index + 1} label`}
                    placeholder="Optional label, e.g. Roof at night"
                    onValueChange={(value) =>
                      update(greeting().id, { label: value })
                    }
                  />
                  <span class="text-muted-foreground text-xs tabular-nums">
                    {countTokens(greeting().text).toLocaleString()} token(s) ·{" "}
                    {greeting().text.length} / 1000
                  </span>
                </div>
              </div>
            );
          }}
        </For>
      </div>

      <div class="flex flex-wrap items-center justify-between gap-2">
        <Button type="button" variant="outline" onClick={add}>
          <PlusIcon class="size-4" />
          Add greeting
        </Button>
      </div>

      <FieldError message={props.error} />

      <ConfirmDialog
        open={pendingDelete() !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null);
        }}
        title="Delete this greeting?"
        description={
          props.defaultId === pendingDelete()?.id
            ? "This greeting is the default opening message; the next greeting will become the default when it is removed."
            : "This greeting will be removed from the bot."
        }
        confirmLabel="Delete greeting"
        onConfirm={() => {
          const greeting = pendingDelete();
          if (!greeting) return;
          remove(greeting.id);
          setPendingDelete(null);
        }}
      />
    </div>
  );
}
