import { ComboboxCreate } from "@ui-sdk/solid/combobox";
import { For, Show, createMemo, createSignal } from "solid-js";

import { PlusIcon, XIcon } from "~/components/icons";
import {
  Combobox,
  ComboboxChip,
  ComboboxChipInput,
  ComboboxChipRemove,
  ComboboxChips,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxItemText,
  ComboboxList,
  ComboboxValue,
} from "~/components/ui/combobox";
import { cn } from "~/lib/utils";

export interface TagFieldProps {
  /** Controlled selected tags. Omit to let the field manage its own state. */
  value?: string[];
  /** Initial tags when uncontrolled. */
  defaultValue?: string[];
  /** Called with the normalized, de-duplicated tag list on every change. */
  onValueChange?: (tags: string[]) => void;
  /** Tags offered in the dropdown. New tags can still be created. */
  suggestions?: readonly string[];
  /** Allow creating tags that aren't in `suggestions`. Default `true`. */
  creatable?: boolean;
  /** Maximum number of tags that can be selected. */
  max?: number;
  /** Visible label text. */
  label?: string;
  /** Helper text rendered under the field. */
  description?: string;
  /** Placeholder shown in the empty input. */
  placeholder?: string;
  /** Input id, used to associate the visible label. */
  id?: string;
  /** Form field name; selected tags are submitted under it. */
  name?: string;
  disabled?: boolean;
  class?: string;
}

function normalizeTag(raw: string): string {
  return raw
    .trim()
    .replace(/^#+/, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function normalizeTags(tags: readonly string[]): string[] {
  const result: string[] = [];
  for (const tag of tags) {
    const normalized = normalizeTag(tag);
    if (normalized && !result.includes(normalized)) result.push(normalized);
  }
  return result;
}

/**
 * Multi-select tag input. Search existing tags, pick several, or type a new
 * tag and create it. Used wherever content tags are chosen.
 */
export function TagField(props: TagFieldProps) {
  const [internal, setInternal] = createSignal<string[]>(
    normalizeTags(props.defaultValue ?? []),
  );
  const [created, setCreated] = createSignal<string[]>([]);

  const selected = () => normalizeTags(props.value ?? internal());

  const suggestions = createMemo(() => {
    const set = new Set<string>();
    for (const tag of props.suggestions ?? []) {
      const normalized = normalizeTag(tag);
      if (normalized) set.add(normalized);
    }
    for (const tag of created()) set.add(tag);
    for (const tag of selected()) set.add(tag);
    return [...set].sort((a, b) => a.localeCompare(b));
  });

  const commit = (next: readonly string[]) => {
    const normalized = normalizeTags(next);
    if (props.value === undefined) setInternal(normalized);
    props.onValueChange?.(normalized);
  };

  const createTag = (query: string) => {
    const tag = normalizeTag(query);
    if (!tag) return;
    setCreated((list) => (list.includes(tag) ? list : [...list, tag]));
    const current = selected();
    if (props.max !== undefined && current.length >= props.max) return;
    if (!current.includes(tag)) commit([...current, tag]);
  };

  return (
    <div class={cn("space-y-1.5", props.class)}>
      <Show when={props.label}>
        <label for={props.id} class="text-sm font-medium">
          {props.label}
        </label>
      </Show>

      <Combobox
        multiple
        name={props.name}
        disabled={props.disabled}
        maxSelected={props.max}
        value={selected()}
        onValueChange={(next) => commit(next)}
        itemToLabel={(tag) => tag}
        autoHighlight
      >
        <ComboboxChips class="h-auto">
          <ComboboxValue>
            {(state) => (
              <For each={state.value as string[]}>
                {(tag, index) => (
                  <ComboboxChip value={tag}>
                    {state.labels[index()]}
                    <ComboboxChipRemove aria-label={`Remove ${tag}`}>
                      <XIcon class="size-3" />
                    </ComboboxChipRemove>
                  </ComboboxChip>
                )}
              </For>
            )}
          </ComboboxValue>
          <ComboboxChipInput
            id={props.id}
            aria-label={props.label ?? "Tags"}
            placeholder={
              selected().length === 0
                ? (props.placeholder ?? "Search or add tags…")
                : "Add another tag…"
            }
          />
        </ComboboxChips>

        <ComboboxContent>
          <ComboboxEmpty>No tags matched. Type to create one.</ComboboxEmpty>
          <ComboboxList>
            <For each={suggestions()}>
              {(tag) => (
                <ComboboxItem value={tag} label={tag}>
                  <ComboboxItemText>
                    {(state) =>
                      state.segments.map((segment) =>
                        segment.match ? (
                          <mark class="bg-primary/20 text-foreground rounded-sm px-0.5">
                            {segment.text}
                          </mark>
                        ) : (
                          segment.text
                        ),
                      )
                    }
                  </ComboboxItemText>
                </ComboboxItem>
              )}
            </For>

            <Show when={props.creatable !== false}>
              <ComboboxCreate
                minLength={1}
                onCreate={createTag}
                class="relative flex w-full cursor-default items-center gap-2 rounded-md py-1 pr-8 pl-1.5 text-sm select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground"
              >
                {(state) => (
                  <span class="flex min-w-0 items-center gap-2">
                    <PlusIcon class="size-4 shrink-0" />
                    <span class="truncate">
                      <Show when={!state.pending} fallback="Creating…">
                        Create “{state.query}”
                      </Show>
                    </span>
                  </span>
                )}
              </ComboboxCreate>
            </Show>
          </ComboboxList>
        </ComboboxContent>
      </Combobox>

      <Show when={props.description}>
        <p class="text-muted-foreground text-xs">{props.description}</p>
      </Show>
    </div>
  );
}
