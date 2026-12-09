import { For, Show } from "solid-js";

import { CheckIcon, CrownIcon, UserIcon } from "~/components/icons";
import { PageHeader } from "~/components/page-header";
import { buttonVariants } from "~/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
import { THEMES, useTheme } from "~/lib/theme";
import { cn } from "~/lib/utils";

/** Appearance and account preferences. */
export function SettingsPage() {
  const theme = useTheme();

  return (
    <div class="mx-auto max-w-4xl">
      <PageHeader
        title="Settings"
        description="Personalize how Charia looks and where it takes you."
      />

      <div class="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle class="text-base">Appearance</CardTitle>
            <CardDescription>
              Pick the theme that fits your desk. Changes apply immediately.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <For each={THEMES}>
                {(flavor) => {
                  const active = () => theme.theme() === flavor.name;
                  return (
                    <button
                      type="button"
                      aria-pressed={active() ? "true" : "false"}
                      onClick={() => theme.setTheme(flavor.name)}
                      class={cn(
                        "hover:bg-muted/50 flex items-center gap-3 rounded-lg border p-3 text-left transition-colors",
                        "focus-visible:ring-ring/50 outline-none focus-visible:ring-3",
                        active() ? "border-primary ring-primary/30 ring-2" : "border-border",
                      )}
                    >
                      <span
                        class="size-8 shrink-0 rounded-full border"
                        style={{
                          "background-color": flavor.base,
                          "border-color": flavor.accent,
                        }}
                      />
                      <span class="min-w-0 flex-1">
                        <span class="block text-sm font-medium">{flavor.label}</span>
                        <span class="text-muted-foreground block text-xs">
                          {flavor.isDark ? "Dark" : "Light"}
                        </span>
                      </span>
                      <Show when={active()}>
                        <CheckIcon class="text-primary size-4" />
                      </Show>
                    </button>
                  );
                }}
              </For>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle class="text-base">Account</CardTitle>
            <CardDescription>
              Manage your profile details and subscription plan.
            </CardDescription>
          </CardHeader>
          <CardContent class="flex flex-col gap-2 sm:flex-row">
            <a
              href="/profile"
              class={cn(buttonVariants({ variant: "outline" }), "justify-start")}
            >
              <UserIcon class="size-4" />
              Edit profile
            </a>
            <a
              href="/subscription"
              class={cn(buttonVariants({ variant: "outline" }), "justify-start")}
            >
              <CrownIcon class="size-4" />
              Manage subscription
            </a>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
