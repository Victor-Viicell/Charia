import { For, Show } from "solid-js";

import { PinIcon, XIcon } from "~/components/icons";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import type { SessionMessage } from "~/lib/content";
import { richTextToPlainText } from "~/lib/plain-text";

export interface PinnedMessagesDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  messages: SessionMessage[];
  speaker: string;
  /** Pinned-message allowance for the caller's plan; null means unlimited. */
  limit?: number | null;
  busyId: string | null;
  onJump: (messageId: string) => void;
  onUnpin: (message: SessionMessage) => void;
}

/** All messages pinned to keep in the character's long-term memory. */
export function PinnedMessagesDialog(props: PinnedMessagesDialogProps) {
  const pinned = () =>
    props.messages
      .filter((message) => message.pinned)
      .sort((a, b) => b.createdAt - a.createdAt);

  const preview = (message: SessionMessage) => {
    const text = richTextToPlainText(message.content);
    return text.length > 220 ? `${text.slice(0, 220)}…` : text;
  };

  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent class="sm:max-w-lg">
        <DialogHeader>
          <span class="bg-primary/10 text-primary mb-1 grid size-10 place-items-center rounded-full">
            <PinIcon class="size-5" />
          </span>
          <DialogTitle>Pinned messages</DialogTitle>
          <DialogDescription>
            Pinned messages stay in this character's memory, even when older
            turns are summarized or dropped.
          </DialogDescription>
        </DialogHeader>

        <div class="bg-muted/40 flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs">
          <span class="text-muted-foreground">Pinned memories</span>
          <span class="font-medium tabular-nums">
            {pinned().length}/{props.limit ?? "∞"}
          </span>
        </div>

        <Show
          when={pinned().length > 0}
          fallback={
            <div class="border-border text-muted-foreground grid place-items-center gap-2 rounded-lg border border-dashed p-8 text-center text-sm">
              <PinIcon class="size-5" />
              <p>
                No pinned messages yet. Pin a message from its actions menu to
                keep it in long-term memory.
              </p>
            </div>
          }
        >
          <div class="space-y-2">
            <p class="text-muted-foreground text-xs">
              {pinned().length} pinned{" "}
              {pinned().length === 1 ? "message" : "messages"}
            </p>
            <div class="border-border max-h-96 space-y-2 overflow-y-auto pr-1">
              <For each={pinned()}>
                {(message) => {
                  const isUser = message.role === "user";
                  return (
                    <div class="bg-muted/30 flex items-start gap-2 rounded-lg border px-3 py-2">
                      <PinIcon class="text-primary mt-0.5 size-3.5 shrink-0" />
                      <div class="min-w-0 flex-1 space-y-1">
                        <div class="flex items-center gap-2">
                          <span class="truncate text-xs font-semibold">
                            {isUser ? "You" : props.speaker}
                          </span>
                          <span class="text-muted-foreground text-[10px] tabular-nums">
                            {new Date(message.createdAt).toLocaleDateString()}
                          </span>
                        </div>
                        <p class="text-muted-foreground text-xs leading-relaxed break-words">
                          {preview(message)}
                        </p>
                        <div class="flex flex-wrap gap-1.5 pt-1">
                          <Button
                            type="button"
                            size="xs"
                            variant="outline"
                            disabled={props.busyId === message.id}
                            onClick={() => props.onJump(message.id)}
                          >
                            Jump to message
                          </Button>
                          <Button
                            type="button"
                            size="xs"
                            variant="ghost"
                            disabled={props.busyId === message.id}
                            onClick={() => props.onUnpin(message)}
                          >
                            <XIcon class="size-3.5" />
                            Unpin
                          </Button>
                        </div>
                      </div>
                    </div>
                  );
                }}
              </For>
            </div>
          </div>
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
