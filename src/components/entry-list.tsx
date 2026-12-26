import { For, Show, createSignal } from "solid-js";

import { ConfirmDialog } from "~/components/confirm-dialog";

import { FieldError, LabeledField } from "~/components/form-field";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  PencilIcon,
  PlusIcon,
  TrashIcon,
} from "~/components/icons";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { Switch } from "~/components/ui/switch";
import { Textarea } from "~/components/ui/textarea";
import { countTokens } from "~/lib/tokenizer";
import { cn } from "~/lib/utils";

/** A lorebook entry while it is being edited in the form. */
export interface LorebookEntryDraft {
  /** Stable key so reordering keeps the right row focused. */
  id: string;
  title: string;
  /** Comma-separated keywords, kept as typed. */
  keywords: string;
  /** Comma-separated secondary keywords. */
  secondaryKeywords: string;
  content: string;
  enabled: boolean;
  insertionOrder: number;
  caseSensitive: boolean;
  priority: number;
  selective: boolean;
  selectiveLogic: "and" | "not";
  constant: boolean;
  probability: number;
}

const MAX_CONTENT = 8000;

let entrySeq = 0;

/** Build an empty entry with a stable local id. */
export function createEntryDraft(): LorebookEntryDraft {
  entrySeq += 1;
  return {
    id: `entry-${entrySeq}`,
    title: "",
    keywords: "",
    secondaryKeywords: "",
    content: "",
    enabled: true,
    insertionOrder: 10,
    caseSensitive: false,
    priority: 10,
    selective: false,
    selectiveLogic: "and",
    constant: false,
    probability: 100,
  };
}

/** Clamp a raw number input into a valid range, falling back when empty. */
function clampNumber(raw: string, fallback: number, min: number, max: number): number {
  const value = Number.parseInt(raw, 10);
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

export interface EntryListProps {
  value: LorebookEntryDraft[];
  onChange: (next: LorebookEntryDraft[]) => void;
  error?: string;
  /** Called alongside edits so the page can clear a stale error. */
  onEdit?: () => void;
}

/**
 * Compact repeater for a lorebook's entries. Rows show the entry name and can be
 * reordered or opened in a dialog to edit keywords, content, and activation
 * rules.
 */
export function EntryList(props: EntryListProps) {
  const [editing, setEditing] = createSignal<LorebookEntryDraft | null>(null);
  const [dialogOpen, setDialogOpen] = createSignal(false);
  const [pendingDelete, setPendingDelete] = createSignal<
    LorebookEntryDraft | null
  >(null);
  const totalTokens = () =>
    props.value.reduce((sum, entry) => sum + countTokens(entry.content), 0);

  const openEditor = (entry: LorebookEntryDraft) => {
    setEditing({ ...entry });
    setDialogOpen(true);
  };

  const closeEditor = () => setDialogOpen(false);

  const commit = (next: LorebookEntryDraft[]) => {
    props.onChange(next);
    props.onEdit?.();
  };

  const update = (id: string, patch: Partial<LorebookEntryDraft>) => {
    commit(
      props.value.map((entry) =>
        entry.id === id ? { ...entry, ...patch } : entry,
      ),
    );
  };

  const add = () => {
    commit([...props.value, createEntryDraft()]);
  };

  const remove = (id: string) => {
    props.onChange(props.value.filter((entry) => entry.id !== id));
    props.onEdit?.();
  };

  const move = (index: number, delta: number) => {
    const target = index + delta;
    if (target < 0 || target >= props.value.length) return;
    const next = [...props.value];
    [next[index], next[target]] = [next[target], next[index]];
    commit(next);
  };

  const patchEditing = (patch: Partial<LorebookEntryDraft>) =>
    setEditing((current) => (current ? { ...current, ...patch } : current));

  const saveEditing = () => {
    const draft = editing();
    if (!draft) return;
    update(draft.id, draft);
    closeEditor();
  };

  return (
    <div class="space-y-3">
      <div class="flex items-center justify-between gap-2">
        <span class="text-sm font-medium">Entries</span>
        <span class="text-muted-foreground text-xs tabular-nums">
          {props.value.length} entries · {totalTokens().toLocaleString()} token(s)
        </span>
      </div>

      <div class="space-y-2">
        <For each={props.value} keyed={false}>
          {(entry, index) => (
            <div class="flex items-center gap-2 rounded-lg border p-2">
              <div class="flex shrink-0 flex-col gap-0.5">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Move entry up"
                  disabled={index === 0}
                  onClick={() => move(index, -1)}
                >
                  <ArrowUpIcon />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Move entry down"
                  disabled={index === props.value.length - 1}
                  onClick={() => move(index, 1)}
                >
                  <ArrowDownIcon />
                </Button>
              </div>

              <Input
                value={entry().title}
                maxlength={120}
                aria-label={`Entry ${index + 1} name`}
                placeholder="Entry name"
                onValueChange={(value) =>
                  update(entry().id, { title: value })
                }
              />

              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={`Edit entry ${index + 1}`}
                onClick={() => openEditor(entry())}
              >
                <PencilIcon />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={`Delete entry ${index + 1}`}
                onClick={() => setPendingDelete(entry())}
              >
                <TrashIcon />
              </Button>
            </div>
          )}
        </For>
      </div>

      <div class="flex flex-wrap items-center justify-between gap-2">
        <Button type="button" variant="outline" onClick={add}>
          <PlusIcon class="size-4" />
          Add new entry
        </Button>
      </div>

      <FieldError message={props.error} />

      <ConfirmDialog
        open={pendingDelete() !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null);
        }}
        title="Delete this entry?"
        description={
          pendingDelete()?.title.trim()
            ? `“${pendingDelete()!.title.trim()}” will be removed from this lorebook.`
            : "This entry will be removed from this lorebook."
        }
        confirmLabel="Delete entry"
        onConfirm={() => {
          const entry = pendingDelete();
          if (!entry) return;
          remove(entry.id);
          setPendingDelete(null);
        }}
      />

      <Dialog
        open={dialogOpen()}
        onOpenChange={(open) => {
          if (!open) closeEditor();
        }}
      >
        <DialogContent class="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Edit entry</DialogTitle>
          </DialogHeader>

          <Show when={editing()}>
            {(entry) => (
              <div class="scrollbar-thin max-h-[65vh] space-y-4 overflow-y-auto pr-3">
                <LabeledField id="entry-name" label="Name">
                  <Input
                    id="entry-name"
                    value={entry().title}
                    maxlength={120}
                    placeholder="Entry name"
                    onValueChange={(value) => patchEditing({ title: value })}
                  />
                </LabeledField>

                <LabeledField
                  id="entry-keywords"
                  label="Keywords"
                  hint="Comma-separated. The keys that activate the content."
                >
                  <Input
                    id="entry-keywords"
                    value={entry().keywords}
                    placeholder="e.g. circle, shape, round, cylinder"
                    onValueChange={(value) => patchEditing({ keywords: value })}
                  />
                </LabeledField>

                <LabeledField
                  id="entry-secondary"
                  label="Secondary keywords"
                  hint="Additional keys required to activate the content. Used only when Selective is on."
                >
                  <Input
                    id="entry-secondary"
                    value={entry().secondaryKeywords}
                    placeholder="e.g. circle, shape, round, cylinder"
                    onValueChange={(value) =>
                      patchEditing({ secondaryKeywords: value })
                    }
                  />
                </LabeledField>

                <LabeledField
                  id="entry-content"
                  label="Content"
                  hint={`The content that gets activated. ${countTokens(entry().content).toLocaleString()} token(s). Supports {{user}} and {{char}} macros.`}
                >
                  <Textarea
                    id="entry-content"
                    value={entry().content}
                    rows={5}
                    maxlength={MAX_CONTENT}
                    placeholder="{{char}} likes fruits and vegetables."
                    onInput={(event) =>
                      patchEditing({ content: event.currentTarget.value })
                    }
                  />
                </LabeledField>

                <SwitchRow
                  label="Enabled"
                  hint="Whether this entry is enabled."
                  checked={entry().enabled}
                  onChange={(checked) => patchEditing({ enabled: checked })}
                />

                <div class="grid gap-4 sm:grid-cols-2">
                  <LabeledField
                    id="entry-order"
                    label="Insertion order"
                    hint="Lower values are inserted higher."
                  >
                    <Input
                      id="entry-order"
                      type="number"
                      min={0}
                      max={1000}
                      value={String(entry().insertionOrder)}
                      onInput={(event) =>
                        patchEditing({
                          insertionOrder: clampNumber(
                            event.currentTarget.value,
                            entry().insertionOrder,
                            0,
                            1000,
                          ),
                        })
                      }
                    />
                  </LabeledField>

                  <LabeledField
                    id="entry-priority"
                    label="Priority"
                    hint="Lower priority is discarded first when the budget is reached."
                  >
                    <Input
                      id="entry-priority"
                      type="number"
                      min={0}
                      max={1000}
                      value={String(entry().priority)}
                      onInput={(event) =>
                        patchEditing({
                          priority: clampNumber(
                            event.currentTarget.value,
                            entry().priority,
                            0,
                            1000,
                          ),
                        })
                      }
                    />
                  </LabeledField>
                </div>

                <SwitchRow
                  label="Case sensitivity"
                  hint="Whether the keywords are case-sensitive."
                  checked={entry().caseSensitive}
                  onChange={(checked) => patchEditing({ caseSensitive: checked })}
                />

                <SwitchRow
                  label="Selective"
                  hint="Whether both primary and secondary keywords are required."
                  checked={entry().selective}
                  onChange={(checked) => patchEditing({ selective: checked })}
                />

                <div class={cn("space-y-2", !entry().selective && "opacity-50")}>
                  <p class="text-sm font-medium">Selective logic</p>
                  <div
                    role="radiogroup"
                    aria-label="Selective logic"
                    class="bg-muted flex gap-1 rounded-lg p-1"
                  >
                    <For each={["and", "not"] as const}>
                      {(logic) => {
                        const active = () => entry().selectiveLogic === logic;
                        return (
                          <button
                            type="button"
                            role="radio"
                            aria-checked={active() ? "true" : "false"}
                            disabled={!entry().selective}
                            onClick={() => patchEditing({ selectiveLogic: logic })}
                            class={cn(
                              "flex flex-1 items-center justify-center rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                              active()
                                ? "bg-background text-foreground shadow-sm"
                                : "text-muted-foreground hover:text-foreground",
                            )}
                          >
                            {logic === "and" ? "AND" : "NOT"}
                          </button>
                        );
                      }}
                    </For>
                  </div>
                  <p class="text-muted-foreground text-xs">
                    Whether secondary keywords should be included or excluded.
                    Ignored when Selective is off.
                  </p>
                </div>

                <SwitchRow
                  label="Constant"
                  hint="Whether to always trigger the entry, within the token budget."
                  checked={entry().constant}
                  onChange={(checked) => patchEditing({ constant: checked })}
                />

                <LabeledField
                  id="entry-probability"
                  label="Probability"
                  hint="Chance the content activates when the entry is triggered."
                >
                  <div class="relative">
                    <Input
                      id="entry-probability"
                      type="number"
                      min={0}
                      max={100}
                      value={String(entry().probability)}
                      class="pr-8"
                      onInput={(event) =>
                        patchEditing({
                          probability: clampNumber(
                            event.currentTarget.value,
                            entry().probability,
                            0,
                            100,
                          ),
                        })
                      }
                    />
                    <span class="text-muted-foreground pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm">
                      %
                    </span>
                  </div>
                </LabeledField>
              </div>
            )}
          </Show>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={closeEditor}>
              Cancel
            </Button>
            <Button type="button" onClick={saveEditing}>
              Update entry
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

interface SwitchRowProps {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

function SwitchRow(props: SwitchRowProps) {
  return (
    <div class="flex items-center justify-between gap-4 rounded-lg border p-3">
      <div class="space-y-0.5">
        <p class="text-sm font-medium">{props.label}</p>
        <Show when={props.hint}>
          <p class="text-muted-foreground text-xs">{props.hint}</p>
        </Show>
      </div>
      <Switch
        aria-label={props.label}
        checked={props.checked}
        onCheckedChange={(checked) => props.onChange(checked)}
      />
    </div>
  );
}
