import { createEffect, createSignal } from "solid-js";
import { type JSX } from "@solidjs/web";

import { LabeledField } from "~/components/form-field";
import { Input } from "~/components/ui/input";

function parseNumberText(raw: string): number | null {
  const trimmed = raw.trim();
  if (
    !trimmed ||
    trimmed === "-" ||
    trimmed === "+" ||
    trimmed.endsWith(".")
  ) {
    return null;
  }
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

export interface NumberFieldProps {
  id: string;
  label: string;
  value: number;
  onChange: (value: number) => void;
  hint?: string;
  action?: JSX.Element;
  min?: number;
  max?: number;
  step?: number | "any";
}

/** Numeric input for the shared `Input` primitive (onValueChange + text buffer). */
export function NumberField(props: NumberFieldProps) {
  const [text, setText] = createSignal(String(props.value));

  createEffect(
    () => props.value,
    (value) => {
      const parsed = parseNumberText(text());
      if (parsed === null || parsed !== value) setText(String(value));
    },
  );

  return (
    <LabeledField
      id={props.id}
      label={props.label}
      hint={props.hint}
      action={props.action}
    >
      <Input
        id={props.id}
        type="number"
        inputmode="decimal"
        min={props.min ?? 0}
        max={props.max}
        step={props.step ?? "any"}
        value={text()}
        onValueChange={(next) => {
          setText(next);
          const parsed = parseNumberText(next);
          if (parsed !== null) props.onChange(parsed);
        }}
      />
    </LabeledField>
  );
}
