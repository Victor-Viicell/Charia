import { createSignal } from "solid-js";

import { DEFAULT_PERSONA_BEHAVIOR } from "./behavior";
import {
  createPersona,
  deletePersona,
  fetchPersonaDefaults,
  fetchPersonas,
  updatePersona,
  updatePersonaDefaults,
  type Persona,
  type PersonaDefaults,
} from "./content";
import type { PersonaFormValues } from "./schemas";

/**
 * Shared reactive store for the signed-in user's personas. The database is the
 * source of truth; pages call `loadPersonas` with the current user's key so a
 * different account never sees the previous list.
 */
const [personas, setPersonas] = createSignal<Persona[]>([]);
const [personaDefaults, setPersonaDefaults] = createSignal<PersonaDefaults>({
  behavior: { ...DEFAULT_PERSONA_BEHAVIOR },
  customInstruction: "",
});
let loadedKey: string | null = null;
let defaultsKey: string | null = null;

export { personaDefaults, personas };

export async function loadPersonas(
  userKey: string,
  force = false,
): Promise<Persona[]> {
  if (!force && loadedKey === userKey) {
    // Callers invoke this from effect callbacks, so resolve the cached list
    // after the effect scope ends instead of reading the store untracked.
    return Promise.resolve().then(() => personas());
  }
  const list = await fetchPersonas();
  loadedKey = userKey;
  setPersonas(list);
  return list;
}

export async function loadPersonaDefaults(
  userKey: string,
  force = false,
): Promise<PersonaDefaults> {
  if (!force && defaultsKey === userKey) {
    return Promise.resolve().then(() => personaDefaults());
  }
  const defaults = await fetchPersonaDefaults();
  defaultsKey = userKey;
  setPersonaDefaults(defaults);
  return defaults;
}

export async function savePersonaDefaults(
  values: Partial<PersonaDefaults>,
): Promise<PersonaDefaults> {
  const defaults = await updatePersonaDefaults(values);
  setPersonaDefaults(defaults);
  return defaults;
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
  defaultsKey = null;
  setPersonas([]);
  setPersonaDefaults({
    behavior: { ...DEFAULT_PERSONA_BEHAVIOR },
    customInstruction: "",
  });
}
