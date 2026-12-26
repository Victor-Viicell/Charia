import { For, Show } from "solid-js";

import {
  BEHAVIOR_GROUPS,
  type BehaviorSettings,
} from "~/lib/behavior";
import { cn } from "~/lib/utils";

export interface BehaviorSettingsFieldsProps {
  value: BehaviorSettings;
  onChange: (id: keyof BehaviorSettings, value: string) => void;
}

/**
 * Segmented radio controls for the hidden behaviour prompt. Each group shows
 * its options inline; the chosen option's hint explains what it does.
 */
export function BehaviorSettingsFields(props: BehaviorSettingsFieldsProps) {
  return (
    <div class="space-y-5">
      <For each={BEHAVIOR_GROUPS}>
        {(group) => {
          const selected = () =>
            group.choices.find((choice) => choice.value === props.value[group.id]);
          return (
            <div class="space-y-2">
              <p class="text-sm font-medium">{group.label}</p>
              <div
                role="radiogroup"
                aria-label={group.label}
                class="bg-muted flex gap-1 rounded-lg p-1"
              >
                <For each={group.choices}>
                  {(choice) => {
                    const active = () => props.value[group.id] === choice.value;
                    return (
                      <button
                        type="button"
                        role="radio"
                        aria-checked={active() ? "true" : "false"}
                        onClick={() => props.onChange(group.id, choice.value)}
                        class={cn(
                          "flex min-w-0 flex-1 items-center justify-center rounded-md px-2 py-1.5 text-center text-sm leading-tight font-medium wrap-break-word transition-colors sm:px-3",
                          active()
                            ? "bg-background text-foreground shadow-sm"
                            : "text-muted-foreground hover:text-foreground",
                        )}
                      >
                        {choice.label}
                      </button>
                    );
                  }}
                </For>
              </div>
              <Show when={selected()?.hint}>
                {(hint) => (
                  <p class="text-muted-foreground text-xs">{hint()}</p>
                )}
              </Show>
            </div>
          );
        }}
      </For>
    </div>
  );
}
