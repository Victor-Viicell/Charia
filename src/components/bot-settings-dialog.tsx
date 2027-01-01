import { Show, createEffect, createMemo, createSignal } from "solid-js";

import { BehaviorSettingsFields } from "~/components/behavior-settings";
import { PromptSectionsPreview } from "~/components/prompt-sections-preview";
import {
  LockIcon,
  RadioTowerIcon,
  SlidersIcon,
} from "~/components/icons";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { Textarea } from "~/components/ui/textarea";
import {
  DEFAULT_BEHAVIOR,
  behaviorSchema,
  type BehaviorSettings,
} from "~/lib/behavior";
import { buildPromptSections } from "~/lib/prompt-sections";
import type { MacroContext } from "~/lib/macros";
import {
  refreshSessionSnapshot,
  setSessionOverrides,
  type BotDefinitionOverrides,
  type SessionBotSnapshot,
  type SessionDetail,
} from "~/lib/content";
import { relativeTime } from "~/lib/time";

export interface BotSettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sessionId: string;
  snapshot: SessionBotSnapshot | null;
  overrides: BotDefinitionOverrides | null;
  snapshotAt: number | null;
  /** Session-level values that fill the remaining prompt sections. */
  language?: string | null;
  memorySummary?: string | null;
  persona?: { name: string; description: string } | null;
  onUpdated: (session: SessionDetail) => void;
}

function snapshotBehavior(snapshot: SessionBotSnapshot | null): BehaviorSettings {
  const parsed = behaviorSchema.safeParse({
    ...DEFAULT_BEHAVIOR,
    ...(snapshot?.behavior ?? {}),
  });
  return parsed.success ? parsed.data : { ...DEFAULT_BEHAVIOR };
}

function effectiveBehavior(
  snapshot: SessionBotSnapshot | null,
  overrides: BotDefinitionOverrides | null,
): BehaviorSettings {
  const parsed = behaviorSchema.safeParse({
    ...DEFAULT_BEHAVIOR,
    ...(snapshot?.behavior ?? {}),
    ...(overrides?.behavior ?? {}),
  });
  return parsed.success ? parsed.data : { ...DEFAULT_BEHAVIOR };
}

/** Edits the session's definition overrides, refreshes the snapshot, or restores the originals. */
export function BotSettingsDialog(props: BotSettingsDialogProps) {
  const [inChatName, setInChatName] = createSignal("");
  const [description, setDescription] = createSignal("");
  const [scenario, setScenario] = createSignal("");
  const [customInstruction, setCustomInstruction] = createSignal("");
  const [postHistoryInstruction, setPostHistoryInstruction] = createSignal("");
  const [behavior, setBehavior] = createSignal<BehaviorSettings>({
    ...DEFAULT_BEHAVIOR,
  });
  const [busy, setBusy] = createSignal<
    "save" | "refresh" | "restore" | null
  >(null);
  const [error, setError] = createSignal<string | null>(null);

  const seedFrom = (
    snapshot: SessionBotSnapshot | null,
    overrides: BotDefinitionOverrides | null,
  ) => {
    setInChatName(overrides?.inChatName ?? snapshot?.inChatName ?? "");
    setDescription(overrides?.description ?? snapshot?.description ?? "");
    setScenario(overrides?.scenario ?? snapshot?.scenario ?? "");
    setCustomInstruction(
      overrides?.customInstruction ?? snapshot?.customInstruction ?? "",
    );
    setPostHistoryInstruction(
      overrides?.postHistoryInstruction ??
        snapshot?.postHistoryInstruction ??
        "",
    );
    setBehavior(effectiveBehavior(snapshot, overrides));
    setError(null);
  };

  createEffect(
    () => ({
      open: props.open,
      snapshot: props.snapshot,
      overrides: props.overrides,
    }),
    ({ open, snapshot, overrides }) => {
      if (open) seedFrom(snapshot, overrides);
    },
  );

  const baseline = () => {
    const snapshot = props.snapshot;
    return {
      inChatName: snapshot?.inChatName ?? "",
      description: snapshot?.description ?? "",
      scenario: snapshot?.scenario ?? "",
      customInstruction: snapshot?.customInstruction ?? "",
      postHistoryInstruction: snapshot?.postHistoryInstruction ?? "",
      behavior: snapshotBehavior(snapshot),
    };
  };

  const buildOverrides = (): BotDefinitionOverrides | null => {
    const base = baseline();
    const next: BotDefinitionOverrides = {};
    if (inChatName() !== base.inChatName) next.inChatName = inChatName();
    if (description() !== base.description) next.description = description();
    if (scenario() !== base.scenario) next.scenario = scenario();
    if (customInstruction() !== base.customInstruction) {
      next.customInstruction = customInstruction();
    }
    if (postHistoryInstruction() !== base.postHistoryInstruction) {
      next.postHistoryInstruction = postHistoryInstruction();
    }
    if (JSON.stringify(behavior()) !== JSON.stringify(base.behavior)) {
      next.behavior = behavior();
    }
    return Object.keys(next).length > 0 ? next : null;
  };

  /** Prompt sections are composed from the fields above, never edited directly. */
  const promptSections = createMemo(() =>
    buildPromptSections({
      speaker:
        inChatName().trim() || props.snapshot?.inChatName?.trim() || "Assistant",
      description: description(),
      scenario: scenario(),
      behavior: behavior(),
      customInstruction: customInstruction(),
      postHistoryInstruction: postHistoryInstruction(),
      language: props.language ?? null,
      memorySummary: props.memorySummary ?? null,
      persona: props.persona ?? null,
    }),
  );
  const promptMacros = createMemo<MacroContext>(() => ({
    user: props.persona?.name?.trim() || "User",
    persona: props.persona?.name,
    char:
      inChatName().trim() || props.snapshot?.inChatName?.trim() || "Assistant",
    description: description(),
    scenario: scenario(),
  }));

  const run = async (kind: "save" | "refresh" | "restore") => {
    if (busy()) return;
    setBusy(kind);
    setError(null);
    try {
      if (kind === "refresh") {
        const updated = await refreshSessionSnapshot(props.sessionId);
        props.onUpdated(updated);
        seedFrom(updated.botSnapshot, updated.botOverrides);
        return;
      }
      if (kind === "restore") {
        const updated = await setSessionOverrides(props.sessionId, null);
        props.onUpdated(updated);
        seedFrom(updated.botSnapshot, updated.botOverrides);
        return;
      }
      const updated = await setSessionOverrides(props.sessionId, buildOverrides());
      props.onUpdated(updated);
      props.onOpenChange(false);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Could not update the session.",
      );
    } finally {
      setBusy(null);
    }
  };

  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    void run("save");
  };

  const overridesActive = () =>
    Boolean(props.overrides && Object.keys(props.overrides).length > 0);

  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent class="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <form onSubmit={submit} class="space-y-4">
          <DialogHeader>
            <span class="bg-primary/10 text-primary mb-1 grid size-10 place-items-center rounded-full">
              <SlidersIcon class="size-5" />
            </span>
            <DialogTitle>Bot settings</DialogTitle>
            <DialogDescription>
              Override the definitions this session uses. Unchanged fields
              follow the bot snapshot, and you can restore the originals at any
              time. Definitions support {`{{user}}`} and {`{{char}}`} macros.
            </DialogDescription>
          </DialogHeader>

          <div class="border-border bg-muted/40 flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs">
            <span class="text-muted-foreground flex items-center gap-1.5">
              <LockIcon class="size-3.5" />
              Snapshot from{" "}
              {relativeTime(
                props.snapshotAt ?? props.snapshot?.capturedAt ?? 0,
              )}
            </span>
            <Show when={overridesActive()}>
              <span class="bg-primary/10 text-primary rounded-full px-2 py-0.5 text-[11px] font-medium">
                Overrides active
              </span>
            </Show>
          </div>

          <div class="space-y-4">
            <div class="space-y-1.5">
              <label class="text-sm font-medium" for="override-in-chat-name">
                In-session name
              </label>
              <Input
                id="override-in-chat-name"
                value={inChatName()}
                maxlength={80}
                onValueChange={(value) => setInChatName(value)}
                placeholder="Name shown in this chat…"
              />
            </div>

            <div class="space-y-1.5">
              <label class="text-sm font-medium" for="override-description">
                Description
              </label>
              <Textarea
                id="override-description"
                rows={4}
                value={description()}
                onInput={(event) => setDescription(event.currentTarget.value)}
                placeholder="Describe the character…"
              />
            </div>

            <div class="space-y-1.5">
              <label class="text-sm font-medium" for="override-scenario">
                Scenario
              </label>
              <Textarea
                id="override-scenario"
                rows={3}
                value={scenario()}
                onInput={(event) => setScenario(event.currentTarget.value)}
                placeholder="Where the scene opens…"
              />
            </div>

            <div class="space-y-2">
              <div class="space-y-1">
                <p class="text-sm font-medium">System prompt</p>
                <p class="text-muted-foreground text-xs">
                  Behavior settings shape the system prompt without adding raw
                  prompt text here. Every slider starts at None (no instruction).
                </p>
              </div>
              <BehaviorSettingsFields
                value={behavior()}
                onChange={(id, value) =>
                  setBehavior((current) => ({ ...current, [id]: value }))
                }
              />
            </div>

            <div class="space-y-1.5">
              <label
                class="text-sm font-medium"
                for="override-custom-instruction"
              >
                Custom instruction
              </label>
              <Textarea
                id="override-custom-instruction"
                rows={3}
                value={customInstruction()}
                onInput={(event) =>
                  setCustomInstruction(event.currentTarget.value)
                }
                placeholder="Extra instructions appended to the system prompt…"
              />
            </div>

            <div class="space-y-1.5">
              <label
                class="text-sm font-medium"
                for="override-post-history-instruction"
              >
                Post-history instruction
              </label>
              <Textarea
                id="override-post-history-instruction"
                rows={3}
                value={postHistoryInstruction()}
                onInput={(event) =>
                  setPostHistoryInstruction(event.currentTarget.value)
                }
                placeholder="Instructions placed after the chat history…"
              />
            </div>
          </div>

          <div class="border-border bg-muted/40 space-y-2 rounded-lg border p-3">
            <div class="space-y-1">
              <p class="text-sm font-medium">Prompt structure</p>
              <p class="text-muted-foreground text-xs">
                Each reply is assembled from these sections in order. They are
                built automatically from the fields above and the session's
                persona, memory, language, and linked lorebooks.
              </p>
            </div>
            <div class="max-h-72 overflow-y-auto">
              <PromptSectionsPreview
                sections={promptSections()}
                macros={promptMacros()}
              />
            </div>
          </div>

          <Show when={error()}>
            {(message) => (
              <p class="text-destructive text-sm" role="alert">
                {message()}
              </p>
            )}
          </Show>

          <DialogFooter class="items-stretch gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between!">
            <div class="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busy() !== null}
                onClick={() => void run("refresh")}
                title="Update the bot and lorebooks from their current definitions"
              >
                <RadioTowerIcon class="size-4" />
                {busy() === "refresh" ? "Updating…" : "Update bot"}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busy() !== null}
                onClick={() => void run("restore")}
              >
                {busy() === "restore"
                  ? "Restoring…"
                  : "Restore original definitions"}
              </Button>
            </div>
            <div class="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button
                type="button"
                variant="outline"
                disabled={busy() !== null}
                onClick={() => props.onOpenChange(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={busy() !== null}>
                {busy() === "save" ? "Saving…" : "Save overrides"}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
