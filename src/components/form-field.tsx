import { type JSX } from "@solidjs/web";
import { Show } from "solid-js";

import { cn } from "~/lib/utils";

export interface FieldErrorProps {
  message?: string;
}

/** Inline validation message shown below a field. */
export function FieldError(props: FieldErrorProps) {
  return (
    <Show when={props.message}>
      {(message) => (
        <p class="text-destructive text-sm" role="alert">
          {message()}
        </p>
      )}
    </Show>
  );
}

export interface LabeledFieldProps {
  id: string;
  label: string;
  /** Helper text rendered between the label and the control. */
  hint?: string;
  error?: string;
  /** Optional control rendered beside the label, e.g. a template picker. */
  action?: JSX.Element;
  class?: string;
  children: JSX.Element;
}

/** External label + optional hint + control + inline error. */
export function LabeledField(props: LabeledFieldProps) {
  return (
    <div class={cn("space-y-1.5", props.class)}>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <label for={props.id} class="text-sm font-medium">
          {props.label}
        </label>
        {props.action}
      </div>
      <Show when={props.hint}>
        <p class="text-muted-foreground text-xs">{props.hint}</p>
      </Show>
      {props.children}
      <FieldError message={props.error} />
    </div>
  );
}
