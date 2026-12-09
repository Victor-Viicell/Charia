import { Errored, For, Loading, Show, createMemo } from "solid-js";

import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { fetchTodos, formatTodoDate, supabaseProblem } from "~/lib/todos";

/**
 * Small read-through demo of the Supabase client.
 * `todos` is an async memo: it starts as a promise and resolves to validated rows.
 */
export function SupabaseTodos() {
  const todos = createMemo(() => fetchTodos());

  return (
    <Card>
      <CardHeader>
        <CardTitle class="flex items-center gap-2 text-sm">
          Synced todos
        </CardTitle>
      </CardHeader>
      <CardContent>
        {/* A build without the two variables can never load this, so it says so instead of offering
            a Try again that would fail forever. */}
        <Show
          when={supabaseProblem === null}
          fallback={
            <p class="text-muted-foreground text-sm">
              Supabase is not configured for this build.
            </p>
          }
        >
        <Errored
          fallback={(_error, reset) => (
            <div class="flex flex-col items-start gap-2 text-sm">
              <p class="text-destructive">Couldn't load synced todos.</p>
              <Button variant="ghost" size="sm" onClick={() => reset()}>
                Try again
              </Button>
            </div>
          )}
        >
          <Loading
            fallback={
              <p class="text-muted-foreground text-sm">Loading todos…</p>
            }
          >
            <ul class="space-y-2 text-sm">
              <For
                each={todos()}
                fallback={
                  <li class="text-muted-foreground">No todos yet.</li>
                }
              >
                {(todo) => (
                  <li class="flex items-center gap-2">
                    <span class="truncate">{todo.name}</span>
                    <span class="text-muted-foreground ml-auto text-xs whitespace-nowrap">
                      {formatTodoDate(todo.inserted_at)}
                    </span>
                  </li>
                )}
              </For>
            </ul>
          </Loading>
        </Errored>
        </Show>
      </CardContent>
    </Card>
  );
}
