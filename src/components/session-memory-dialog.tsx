import { Show, createEffect, createSignal } from "solid-js";

import { BrainIcon, SparklesIcon, SquareIcon } from "~/components/icons";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { Switch } from "~/components/ui/switch";
import { Textarea } from "~/components/ui/textarea";
import { byokConfigured } from "~/lib/byok";
import {
  generateSessionSummaryStream,
  updateSession,
  type SessionDetail,
  type SessionMemory,
} from "~/lib/content";
import { getInkTierConfig } from "~/lib/ink";
import { inkState } from "~/lib/ink-state";

export interface SessionMemoryDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sessionId: string;
  memory: SessionMemory | null;
  /** Messages on the active branch right now. */
  messageCount: number;
  /** Whether this session summarizes pruned turns automatically. */
  autoSummary: boolean;
  onUpdated: (session: SessionDetail) => void;
}

/** Long-term chat summary included in the prompt for this session. */
export function SessionMemoryDialog(props: SessionMemoryDialogProps) {
  const [summary, setSummary] = createSignal("");
  const [autoSummary, setAutoSummary] = createSignal(true);
  const [busy, setBusy] = createSignal<"save" | "generate" | null>(null);
  const [error, setError] = createSignal<string | null>(null);
  let controller: AbortController | null = null;

  createEffect(
    () => ({
      open: props.open,
      summary: props.memory?.summary ?? "",
      autoSummary: props.autoSummary,
    }),
    ({ open, summary: saved, autoSummary: auto }) => {
      if (!open) return;
      setSummary(saved);
      setAutoSummary(auto);
      setError(null);
    },
  );

  const tierConfig = () => getInkTierConfig(inkState()?.tier);

  const summariesIncluded = () => {
    const state = inkState();
    if (!state) return true;
    return !getInkTierConfig(state.tier).skipSummary || byokConfigured();
  };

  const hasSavedSummary = () =>
    Boolean(props.memory?.summary.trim()) && props.memory !== null;
  const messagesSinceUpdate = () =>
    Math.max(0, props.messageCount - (props.memory?.messageCount ?? 0));

  const generate = async () => {
    if (busy() === "generate") {
      controller?.abort();
      return;
    }
    if (busy() || props.messageCount === 0) return;
    setBusy("generate");
    setError(null);
    setSummary("");
    const abort = new AbortController();
    controller = abort;
    let accumulated = "";
    try {
      const generated = await generateSessionSummaryStream(
        props.sessionId,
        { signal: abort.signal },
        {
          onDelta: (chunk) => {
            accumulated += chunk;
            setSummary(accumulated);
          },
        },
      );
      setSummary(generated);
    } catch (caught) {
      if (!(caught instanceof Error && caught.name === "AbortError")) {
        setError(
          caught instanceof Error
            ? caught.message
            : "Could not generate a summary.",
        );
      }
    } finally {
      if (controller === abort) controller = null;
      setBusy(null);
    }
  };

  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    if (busy()) return;
    const text = summary().trim();
    setBusy("save");
    setError(null);
    try {
      const updated = await updateSession(props.sessionId, {
        memory: text
          ? { summary: text, messageCount: props.messageCount }
          : null,
        settings: { autoSummary: autoSummary() },
      });
      props.onUpdated(updated);
      props.onOpenChange(false);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Could not save the summary.",
      );
    } finally {
      setBusy(null);
    }
  };

  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent class="sm:max-w-lg">
        <form onSubmit={submit} class="space-y-4">
          <DialogHeader>
            <span class="bg-primary/10 text-primary mb-1 grid size-10 place-items-center rounded-full">
              <BrainIcon class="size-5" />
            </span>
            <DialogTitle>Session memory</DialogTitle>
            <DialogDescription>
              A running summary of this chat that is included in the prompt as
              long-term memory.
            </DialogDescription>
          </DialogHeader>

          <div class="bg-muted/40 grid grid-cols-2 gap-2 rounded-lg border p-3 text-xs">
            <div class="flex items-center justify-between gap-2">
              <span class="text-muted-foreground">Story memory</span>
              <span class="font-medium tabular-nums">
                {tierConfig().maxContext.toLocaleString()} tokens
              </span>
            </div>
            <div class="flex items-center justify-between gap-2">
              <span class="text-muted-foreground">Reply length</span>
              <span class="font-medium tabular-nums">
                {tierConfig().maxTokens.toLocaleString()} tokens
              </span>
            </div>
          </div>

          <div class="flex items-center justify-between gap-4 rounded-lg border p-3">
            <div class="space-y-0.5">
              <p class="text-sm font-medium">Automatic AI summary</p>
              <p class="text-muted-foreground text-xs">
                {summariesIncluded()
                  ? "When the context fills, older turns are trimmed from the prompt and summarized automatically (uses Ink unless you bring your own key). Turning this off still trims older turns, but without summarizing them — story details may be lost."
                  : "Automatic AI summaries are included on Starter and above, or with your own key. Older turns are still trimmed when the context fills, but without a summary."}
              </p>
            </div>
            <Switch
              aria-label="Automatic AI summary"
              checked={autoSummary()}
              disabled={!summariesIncluded()}
              onCheckedChange={(checked) => setAutoSummary(checked)}
            />
          </div>

          <div class="border-border bg-muted/40 flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs">
            <Show
              when={hasSavedSummary()}
              fallback={
                <span class="text-muted-foreground">
                  No summary saved yet
                </span>
              }
            >
              <Show
                when={messagesSinceUpdate() > 0}
                fallback={
                  <span class="text-muted-foreground">
                    Summary is up to date
                  </span>
                }
              >
                <span class="text-muted-foreground">
                  Saved ~
                  <strong class="text-foreground font-medium">
                    {messagesSinceUpdate()}{" "}
                    {messagesSinceUpdate() === 1 ? "message" : "messages"}
                  </strong>{" "}
                  ago
                </span>
              </Show>
            </Show>
            <Show
              when={busy() === "generate"}
              fallback={
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={busy() !== null || props.messageCount === 0}
                  onClick={() => void generate()}
                >
                  <SparklesIcon class="size-3.5" />
                  Generate
                </Button>
              }
            >
              <Button
                type="button"
                variant="outline"
                size="sm"
                title="Stop generating"
                onClick={() => void generate()}
              >
                <SquareIcon class="size-3.5" />
                Stop
              </Button>
            </Show>
          </div>

          <div class="space-y-1.5">
            <label class="text-sm font-medium" for="session-summary">
              Summary
            </label>
            <Textarea
              id="session-summary"
              value={summary()}
              rows={7}
              maxlength={20_000}
              aria-label="Chat summary"
              placeholder="What has happened in this chat so far…"
              class="min-h-40 resize-y"
              onInput={(event) => setSummary(event.currentTarget.value)}
            />
            <p class="text-muted-foreground text-xs">
              Edit the summary if you like, then save it. Generating uses
              Charia's AI provider access or your device-local BYOK key.
            </p>
          </div>

          <Show when={error()}>
            {(message) => (
              <p class="text-destructive text-sm" role="alert">
                {message()}
              </p>
            )}
          </Show>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={busy() !== null}
              onClick={() => props.onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={busy() !== null}>
              {busy() === "save" ? "Saving…" : "Save summary"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
