import { Show, createSignal } from "solid-js";

import { BotIcon, ClockIcon, MessageIcon, TrashIcon } from "~/components/icons";
import { ConfirmDialog } from "~/components/confirm-dialog";
import { getInitials } from "~/components/layout/app-shell";
import { Avatar, AvatarFallback, AvatarImage } from "~/components/ui/avatar";
import { Button, buttonVariants } from "~/components/ui/button";
import { deleteSession, type SessionSummary } from "~/lib/content";
import { shouldBlurNsfw } from "~/lib/profile-preferences";
import { relativeTime } from "~/lib/time";
import { cn } from "~/lib/utils";

export interface SessionCardProps {
  session: SessionSummary;
  /** Called after the session has been deleted on the server. */
  onDeleted?: (id: string) => void;
  /** Optional extra click handler for the Continue link (e.g. close a dialog). */
  onContinue?: () => void;
  class?: string;
}

/**
 * Shared session card pattern:
 * Avatar | Bot name + created time and message count
 * Last message
 * Continue / Delete actions
 */
export function SessionCard(props: SessionCardProps) {
  const [confirmOpen, setConfirmOpen] = createSignal(false);
  const blurAvatar = () => shouldBlurNsfw(props.session.bot.nsfw);

  const messageLabel = () =>
    `${props.session.messageCount} ${
      props.session.messageCount === 1 ? "message" : "messages"
    }`;

  return (
    <>
    <article
      class={`border-border bg-card flex h-full flex-col gap-2.5 rounded-xl border p-3 ${props.class ?? ""}`}
    >
      <div class="flex items-start gap-3">
        <Avatar
          class={cn(
            "size-10 shrink-0 rounded-xl after:rounded-xl",
            blurAvatar() && "overflow-hidden",
          )}
        >
          <Show when={props.session.bot.avatarUrl}>
            {(src) => (
              <AvatarImage
                src={src() ?? ""}
                alt=""
                class={cn("rounded-xl", blurAvatar() && "blur-lg")}
              />
            )}
          </Show>
          <AvatarFallback class="rounded-xl">
            <Show
              when={props.session.bot.name}
              fallback={<BotIcon class="size-5" />}
            >
              {getInitials(props.session.bot.name)}
            </Show>
          </AvatarFallback>
        </Avatar>
        <div class="min-w-0 flex-1">
          <p class="flex min-w-0 items-baseline gap-1.5 text-sm font-semibold">
            <span class="truncate">{props.session.bot.name}</span>
            <Show when={props.session.title}>
              <span class="text-muted-foreground truncate text-xs font-normal">
                · {props.session.title}
              </span>
            </Show>
          </p>
          <p class="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs">
            <span class="inline-flex items-center gap-1">
              <ClockIcon class="size-3.5 shrink-0" />
              {relativeTime(props.session.createdAt)}
            </span>
            <span class="inline-flex items-center gap-1">
              <MessageIcon class="size-3.5 shrink-0" />
              {messageLabel()}
            </span>
          </p>
        </div>
      </div>

      <p class="text-muted-foreground line-clamp-2 flex-1 text-sm">
        {props.session.lastMessage || "No messages yet."}
      </p>

      <div class="grid w-full grid-cols-2 gap-2">
        <a
          href={`/sessions/${encodeURIComponent(props.session.id)}`}
          class={cn(buttonVariants({ size: "sm" }), "w-full")}
          onClick={() => props.onContinue?.()}
        >
          Continue
        </a>
        <Button
          type="button"
          variant="outline"
          size="sm"
          class="text-muted-foreground hover:text-destructive w-full"
          onClick={() => setConfirmOpen(true)}
        >
          <TrashIcon class="size-3.5" />
          Delete
        </Button>
      </div>
    </article>

    <ConfirmDialog
      open={confirmOpen()}
      onOpenChange={setConfirmOpen}
      title="Delete this session?"
      description={`“${props.session.bot.name}” and all of its messages will be permanently removed. This cannot be undone.`}
      confirmLabel="Delete session"
      onConfirm={async () => {
        await deleteSession(props.session.id);
        props.onDeleted?.(props.session.id);
      }}
    />
    </>
  );
}
