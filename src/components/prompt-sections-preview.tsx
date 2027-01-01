import { For, Show } from "solid-js";

import type { BuiltPromptSection } from "~/lib/prompt-sections";
import { substituteMacros, type MacroContext } from "~/lib/macros";
import { cn } from "~/lib/utils";

export interface PromptSectionsPreviewProps {
  sections: BuiltPromptSection[];
  /** When given, `{{user}}` / `{{char}}` macros are resolved in the preview. */
  macros?: MacroContext;
  class?: string;
}

/**
 * Ordered preview of the prompt sections assembled for every reply, mirroring
 * SillyTavern's Chat Completion prompt structure.
 */
export function PromptSectionsPreview(props: PromptSectionsPreviewProps) {
  return (
    <div class={cn("space-y-2", props.class)}>
      <For each={props.sections} keyed={(section) => section.id}>
        {(section, index) => (
          <div class="border-border bg-background/60 rounded-lg border p-3">
            <div class="flex items-baseline gap-2">
              <span class="text-muted-foreground text-[11px] font-medium tabular-nums">
                {index() + 1}
              </span>
              <p class="text-sm font-medium">{section().label}</p>
            </div>
            <p class="text-muted-foreground mt-0.5 text-[11px] leading-relaxed">
              {section().hint}
            </p>
            <Show
              when={section().content.trim()}
              fallback={
                <p class="text-muted-foreground mt-2 text-xs italic">
                  {section().placeholder ?? "Nothing here yet."}
                </p>
              }
            >
              <pre class="text-foreground mt-2 font-mono text-xs leading-relaxed whitespace-pre-wrap">
                {props.macros
                  ? substituteMacros(section().content, props.macros)
                  : section().content}
              </pre>
            </Show>
          </div>
        )}
      </For>
    </div>
  );
}
