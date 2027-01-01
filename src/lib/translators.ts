import { createSignal } from "solid-js";

import {
  createTranslator,
  deleteTranslator,
  fetchTranslators,
  updateTranslator,
  type Translator,
} from "./content";
import type { TranslatorFormValues } from "./schemas";

/**
 * Shared reactive store for the signed-in user's saved translators. Like
 * personas, the database is the source of truth and callers load by user key.
 */
const [translators, setTranslators] = createSignal<Translator[]>([]);
let loadedKey: string | null = null;

export { translators };

export async function loadTranslators(
  userKey: string,
  force = false,
): Promise<Translator[]> {
  if (!force && loadedKey === userKey) {
    return Promise.resolve().then(() => translators());
  }
  const list = await fetchTranslators();
  loadedKey = userKey;
  setTranslators(list);
  return list;
}

export async function addTranslator(
  values: TranslatorFormValues,
): Promise<Translator> {
  const created = await createTranslator(values);
  setTranslators((current) => [...current, created]);
  return created;
}

export async function editTranslator(
  id: string,
  values: TranslatorFormValues,
): Promise<Translator> {
  const updated = await updateTranslator(id, values);
  setTranslators((current) =>
    current.map((translator) =>
      translator.id === id ? updated : translator,
    ),
  );
  return updated;
}

export async function removeTranslator(id: string): Promise<void> {
  await deleteTranslator(id);
  setTranslators((current) =>
    current.filter((translator) => translator.id !== id),
  );
}

/** Clear cached translators, e.g. when the signed-in user changes. */
export function resetTranslators(): void {
  loadedKey = null;
  setTranslators([]);
}
