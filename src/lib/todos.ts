import { todoSchema, type Todo } from "~/lib/schemas";
import { requireSupabase, supabaseProblem } from "~/lib/supabase";

/**
 * Fetch the `todos` table and validate every row with zod.
 * Rows that do not match the schema are dropped instead of poisoning the UI.
 */
export async function fetchTodos(): Promise<Todo[]> {
  const { data, error } = await requireSupabase().from("todos").select();

  if (error) throw error;

  const parsed = todoSchema.array().safeParse(data ?? []);
  if (!parsed.success) {
    throw new Error(`Unexpected todos response: ${parsed.error.message}`);
  }

  return parsed.data;
}

/** Whether this build can reach Supabase at all, and why not when it cannot. */
export { supabaseProblem };

/** Format a todo's timestamp as a short, human-readable date. */
export function formatTodoDate(value: Todo["inserted_at"]): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}
