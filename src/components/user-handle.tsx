import { Show } from "solid-js";

import { TierBadge } from "~/components/tier-badge";
import type { InkTierId } from "~/lib/ink";
import { cn } from "~/lib/utils";

export interface UserHandleProps {
  username: string;
  plan?: InkTierId | null;
  class?: string;
  nameClass?: string;
}

/** `@username` with the user's crescent tier badge, when paid. */
export function UserHandle(props: UserHandleProps) {
  return (
    <span
      class={cn(
        "inline-flex max-w-full min-w-0 items-center gap-1 align-middle",
        props.class,
      )}
    >
      <span
        class={cn("user-handle-text truncate", props.nameClass)}
        data-tier={props.plan ?? "free"}
      >
        @{props.username}
      </span>
      <Show when={props.plan && props.plan !== "free"}>
        <TierBadge tier={props.plan!} size="sm" class="shrink-0" />
      </Show>
    </span>
  );
}
