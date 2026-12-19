import { createSignal } from "solid-js";

import {
  createPersona,
  deletePersona,
  fetchPersonas,
  updatePersona,
  type Persona,
} from "./content";
import type { PersonaFormValues } from "./schemas";

/**
 * Shared reactive store for the signed-in user's personas. The database is the
 * source of truth; pages call `loadPersonas` with the current user's key so a
 * different account never sees the previous list.
 */
const [personas, setPersonas] = createSignal<Persona[]>([]);
let loadedKey: string | null = null;

export { personas };

export async function loadPersonas(
  userKey: string,
  force = false,
): Promise<Persona[]> {
  if (!force && loadedKey === userKey) return personas();
  const list = await fetchPersonas();
  loadedKey = userKey;
  setPersonas(list);
  return list;
}

export async function addPersona(
  values: PersonaFormValues,
): Promise<Persona> {
  const created = await createPersona(values);
  setPersonas((current) => [...current, created]);
  return created;
}

export async function editPersona(
  id: string,
  values: PersonaFormValues,
): Promise<Persona> {
  const updated = await updatePersona(id, values);
  setPersonas((current) =>
    current.map((persona) => (persona.id === id ? updated : persona)),
  );
  return updated;
}

export async function removePersona(id: string): Promise<void> {
  await deletePersona(id);
  setPersonas((current) => current.filter((persona) => persona.id !== id));
}

/** Clear cached personas, e.g. when the signed-in user changes. */
export function resetPersonas(): void {
  loadedKey = null;
  setPersonas([]);
}
