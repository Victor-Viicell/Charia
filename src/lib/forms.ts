import { createSignal } from "solid-js";

export interface FormErrors {
  errors: () => Record<string, string>;
  setErrors: (next: Record<string, string>) => void;
  /** Drop the error for a field once the user starts editing it. */
  clear: (field: string) => void;
}

/** Shared per-field validation state for the app's forms. */
export function createFormErrors(): FormErrors {
  const [errors, setErrors] = createSignal<Record<string, string>>({});

  const clear = (field: string) =>
    setErrors((current) => {
      if (!(field in current)) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });

  return { errors, setErrors, clear };
}
