import { For, Show, createEffect, createSignal } from "solid-js";

import { MessageIcon } from "~/components/icons";
import { SessionCard } from "~/components/session-card";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { Spinner } from "~/components/ui/spinner";
import { fetchSessions, type SessionSummary } from "~/lib/content";

export interface AllSessionsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentSessionId: string;
  botId: string;
  botName: string;
  onDeleted?: (id: string) => void;
}

/** Lists every active session the reader has with one specific bot. */
export function AllSessionsDialog(props: AllSessionsDialogProps) {
  const [sessions, setSessions] = createSignal<SessionSummary[]>([]);
  const [loading, setLoading] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  let seq = 0;

  createEffect(
    () => props.open,
    (open) => {
      if (!open) return;
      const run = ++seq;
      setLoading(true);
      setError(null);
      void fetchSessions(props.botId)
        .then((list) => {
          if (run !== seq) return;
          setSessions(list);
        })
        .catch((caught) => {
          if (run !== seq) return;
          setError(
            caught instanceof Error
              ? caught.message
              : "Could not load the sessions.",
          );
          setSessions([]);
        })
        .finally(() => {
          if (run === seq) setLoading(false);
        });
    },
  );

  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent class="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <span class="bg-primary/10 text-primary mb-1 grid size-10 place-items-center rounded-full">
            <MessageIcon class="size-5" />
          </span>
          <DialogTitle>All sessions</DialogTitle>
          <DialogDescription>
            Every conversation you have with {props.botName}. Pick one to switch
            to it.
          </DialogDescription>
        </DialogHeader>

        <Show
          when={!loading()}
          fallback={
            <div class="grid place-items-center py-8">
              <Spinner class="text-muted-foreground size-5" />
            </div>
          }
        >
          <Show when={error()}>
            {(message) => (
              <p class="text-destructive text-sm" role="alert">
                {message()}
              </p>
            )}
          </Show>

          <Show
            when={sessions().length > 0}
            fallback={
              <div class="text-muted-foreground grid place-items-center gap-2 rounded-lg border border-dashed p-8 text-center text-xs">
                <MessageIcon class="size-5" />
                <p>No sessions with {props.botName} yet.</p>
              </div>
            }
          >
            <div class="space-y-2">
              <For each={sessions()}>
                {(session) => (
                  <SessionCard
                    session={session}
                    class={
                      session.id === props.currentSessionId
                        ? "border-primary/50 ring-primary/20 ring-1"
                        : undefined
                    }
                    onContinue={() => props.onOpenChange(false)}
                    onDeleted={(id) => {
                      setSessions((current) =>
                        current.filter((entry) => entry.id !== id),
                      );
                      props.onDeleted?.(id);
                    }}
                  />
                )}
              </For>
            </div>
          </Show>
        </Show>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => props.onOpenChange(false)}
          >
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
