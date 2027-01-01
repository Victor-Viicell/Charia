import { For, Show } from "solid-js";

import { Slider } from "~/components/ui/slider";
import {
  BEHAVIOR_GROUPS,
  type BehaviorGroup,
  type BehaviorSettings,
} from "~/lib/behavior";

export interface BehaviorSettingsFieldsProps {
  value: BehaviorSettings;
  onChange: (id: keyof BehaviorSettings, value: string) => void;
  /** Override the groups shown; defaults to every bot behavior group. */
  groups?: BehaviorGroup[];
}

/**
 * Discrete sliders for the hidden behaviour prompt. The far-left position is
 * always "None", which removes that group's instruction from the system prompt.
 */
export function BehaviorSettingsFields(props: BehaviorSettingsFieldsProps) {
  return (
    <div class="space-y-5">
      <For each={props.groups ?? BEHAVIOR_GROUPS}>
        {(group) => {
          const index = () => {
            const found = group.choices.findIndex(
              (choice) => choice.value === props.value[group.id],
            );
            return found < 0 ? 0 : found;
          };
          const selected = () => group.choices[index()];
          return (
            <div class="space-y-2">
              <div class="flex items-center justify-between gap-3">
                <p class="text-sm font-medium">{group.label}</p>
                <span class="text-muted-foreground text-xs font-medium">
                  {selected()?.label}
                </span>
              </div>
              <Slider
                min={0}
                max={Math.max(group.choices.length - 1, 0)}
                step={1}
                value={[index()]}
                thumbLabels={[group.label]}
                onValueChange={(next) => {
                  const choice = group.choices[next[0] ?? 0];
                  if (choice) props.onChange(group.id, choice.value);
                }}
              />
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
