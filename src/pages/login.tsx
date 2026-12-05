import { useNavigate } from "@solidjs/router";
import { Show, createSignal } from "solid-js";

import { SparklesIcon } from "~/components/icons";
import { Button } from "~/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
import { Input } from "~/components/ui/input";
import { useAuth } from "~/lib/auth";

/** Mock authentication form. Any username signs you in. */
export function LoginPage() {
  const auth = useAuth();
  const navigate = useNavigate();

  const [username, setUsername] = createSignal("");
  const [password, setPassword] = createSignal("");
  const [error, setError] = createSignal<string | null>(null);

  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    if (!username().trim()) {
      setError("Enter a username to continue.");
      return;
    }
    auth.login(username());
    navigate("/home", { replace: true });
  };

  return (
    <Card>
      <CardHeader>
        <span class="bg-primary/10 text-primary mb-2 grid size-10 place-items-center rounded-full">
          <SparklesIcon class="size-5" />
        </span>
        <CardTitle class="text-xl">Welcome back</CardTitle>
        <CardDescription>
          Sign in to pick up your bots, lorebooks, and sessions.
        </CardDescription>
      </CardHeader>

      <CardContent>
        <form class="flex flex-col gap-4" onSubmit={submit}>
          <div class="space-y-1.5">
            <label for="login-username" class="text-sm font-medium">
              Username
            </label>
            <Input
              id="login-username"
              value={username()}
              onValueChange={(value) => {
                setUsername(value);
                setError(null);
              }}
              placeholder="your-handle"
              autocomplete="username"
            />
          </div>

          <div class="space-y-1.5">
            <label for="login-password" class="text-sm font-medium">
              Password
            </label>
            <Input
              id="login-password"
              type="password"
              value={password()}
              onValueChange={(value) => setPassword(value)}
              placeholder="••••••••"
              autocomplete="current-password"
            />
          </div>

          <Show when={error()}>
            {(message) => (
              <p class="text-destructive text-sm" role="alert">
                {message()}
              </p>
            )}
          </Show>

          <Button type="submit" class="w-full">
            Sign in
          </Button>
        </form>

        <p class="text-muted-foreground mt-4 text-center text-xs">
          Demo build — any username and password will sign you in.
        </p>
      </CardContent>

      <CardFooter class="justify-center text-sm">
        <span class="text-muted-foreground">
          Just browsing?{" "}
          <a href="/bots" class="text-foreground font-medium hover:underline">
            Explore as a guest
          </a>
        </span>
      </CardFooter>
    </Card>
  );
}
