import { useNavigate } from "@solidjs/router";
import { For } from "solid-js";

import {
  DiscordIcon,
  GitHubIcon,
  GoogleIcon,
  SparklesIcon,
} from "~/components/icons";
import { Button } from "~/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
import { useAuth, type AuthProvider } from "~/lib/auth";

const PROVIDERS = [
  { id: "google", label: "Google", Icon: GoogleIcon },
  { id: "discord", label: "Discord", Icon: DiscordIcon },
  { id: "github", label: "GitHub", Icon: GitHubIcon },
] as const;

/** Provider-only sign-in. Demo build — no real OAuth is performed yet. */
export function LoginPage() {
  const auth = useAuth();
  const navigate = useNavigate();

  const signIn = (provider: AuthProvider) => {
    auth.loginWithProvider(provider);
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
          Sign in with a provider to pick up your bots, lorebooks, and sessions.
        </CardDescription>
      </CardHeader>

      <CardContent>
        <div class="flex flex-col gap-2.5">
          <For each={PROVIDERS}>
            {(provider) => {
              const Icon = provider.Icon;
              return (
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  class="w-full justify-start gap-3"
                  onClick={() => signIn(provider.id)}
                >
                  <Icon class="size-5" />
                  Continue with {provider.label}
                </Button>
              );
            }}
          </For>
        </div>

        <p class="text-muted-foreground mt-4 text-center text-xs">
          Demo build — choosing a provider signs you in instantly.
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
