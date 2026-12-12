import { For, Match, Switch } from "solid-js";

import {
  BookIcon,
  BotIcon,
  SparklesIcon,
  TagIcon,
  UsersIcon,
} from "~/components/icons";
import { cn } from "~/lib/utils";

export type KindFilter = "all" | "bots" | "lorebooks" | "users" | "tags";

const KIND_OPTIONS: { id: KindFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "bots", label: "Bots" },
  { id: "lorebooks", label: "Lorebooks" },
  { id: "users", label: "Users" },
  { id: "tags", label: "Tags" },
];

function KindIcon(props: { id: KindFilter; class?: string }) {
  return (
    <Switch fallback={<SparklesIcon class={props.class} />}>
      <Match when={props.id === "bots"}>
        <BotIcon class={props.class} />
      </Match>
      <Match when={props.id === "lorebooks"}>
        <BookIcon class={props.class} />
      </Match>
      <Match when={props.id === "users"}>
        <UsersIcon class={props.class} />
      </Match>
      <Match when={props.id === "tags"}>
        <TagIcon class={props.class} />
      </Match>
    </Switch>
  );
}

export interface KindSwitcherProps {
  value: KindFilter;
  onChange: (id: KindFilter) => void;
}

/** Segmented control to scope a search to one catalog type. */
export function KindSwitcher(props: KindSwitcherProps) {
  return (
    <div
      role="tablist"
      aria-label="Search type"
      class="bg-muted flex w-full gap-1 overflow-x-auto rounded-lg p-1 [scrollbar-width:none] sm:inline-flex sm:w-auto"
    >
      <For each={KIND_OPTIONS}>
        {(option) => {
          const active = () => props.value === option.id;
          return (
            <button
              type="button"
              role="tab"
              aria-selected={active() ? "true" : "false"}
              onClick={() => props.onChange(option.id)}
              class={cn(
                "flex shrink-0 items-center justify-center gap-2 rounded-md px-3 py-1.5 text-sm font-medium transition-colors sm:flex-1",
                active()
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <KindIcon id={option.id} class="size-4" />
              <span class="whitespace-nowrap">{option.label}</span>
            </button>
          );
        }}
      </For>
    </div>
  );
}
