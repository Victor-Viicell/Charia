import { Show, createEffect, createSignal } from "solid-js";

import { getInitials } from "~/components/layout/app-shell";
import {
  BookIcon,
  BotIcon,
  CrownIcon,
  HeartIcon,
  MessageIcon,
} from "~/components/icons";
import { PageHeader } from "~/components/page-header";
import { Avatar, AvatarFallback } from "~/components/ui/avatar";
import { Badge } from "~/components/ui/badge";
import { Button, buttonVariants } from "~/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
import { Input } from "~/components/ui/input";
import { useAuth } from "~/lib/auth";

const PROFILE_STATS = [
  { label: "Bots", value: "12", href: "/my_bots", icon: BotIcon },
  { label: "Lorebooks", value: "4", href: "/my_lorebooks", icon: BookIcon },
  { label: "Favorites", value: "27", href: "/my_favorites", icon: HeartIcon },
];

const PLAN_LABEL = {
  free: "Free",
  plus: "Plus",
  pro: "Pro",
} as const;

export function ProfilePage() {
  const auth = useAuth();

  const [displayName, setDisplayName] = createSignal("");
  // Seed (and re-sync) from the auth store inside a tracking scope.
  createEffect(
    () => auth.user()?.displayName,
    (name) => {
      if (name) setDisplayName(name);
    },
  );
  const [bio, setBio] = createSignal(
    "Worldbuilder, occasional villain, chronic rewriter of prologues.",
  );
  const [saved, setSaved] = createSignal(false);

  const save = (event: SubmitEvent) => {
    event.preventDefault();
    auth.updateProfile({ displayName: displayName().trim() || "Guest" });
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const joined = () => {
    const raw = auth.user()?.joinedAt;
    if (!raw) return "—";
    return new Date(raw).toLocaleDateString(undefined, {
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  };

  return (
    <div class="mx-auto max-w-4xl">
      <PageHeader title="Profile" description="How you show up across Charia.">
        <a href="/subscription" class={buttonVariants({ variant: "outline" })}>
          <CrownIcon class="size-4" />
          Manage subscription
        </a>
      </PageHeader>

      <div class="grid gap-6 lg:grid-cols-3">
        <Card class="lg:col-span-1">
          <CardContent class="flex flex-col items-center gap-3 text-center">
            <Avatar size="lg" class="size-20">
              <AvatarFallback class="text-xl">
                {getInitials(displayName() || "Guest")}
              </AvatarFallback>
            </Avatar>
            <div class="space-y-1">
              <p class="text-lg font-semibold">{displayName() || "Guest"}</p>
              <p class="text-muted-foreground text-sm">
                @{auth.user()?.username ?? "guest"}
              </p>
            </div>
            <Badge variant="secondary" class="gap-1">
              <CrownIcon class="size-3" />
              {PLAN_LABEL[auth.user()?.plan ?? "free"]}
            </Badge>
            <p class="text-muted-foreground text-xs">Joined {joined()}</p>
          </CardContent>
        </Card>

        <Card class="lg:col-span-2">
          <CardHeader>
            <CardTitle class="text-base">Edit profile</CardTitle>
            <CardDescription>
              This is a local demo — changes are saved to this browser only.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={save} class="space-y-4">
              <div class="space-y-1.5">
                <label for="profile-name" class="text-sm font-medium">
                  Display name
                </label>
                <Input
                  id="profile-name"
                  value={displayName()}
                  onValueChange={(value) => setDisplayName(value)}
                />
              </div>

              <div class="space-y-1.5">
                <label for="profile-username" class="text-sm font-medium">
                  Username
                </label>
                <Input
                  id="profile-username"
                  value={auth.user()?.username ?? ""}
                  disabled
                />
              </div>

              <div class="space-y-1.5">
                <label for="profile-bio" class="text-sm font-medium">
                  Bio
                </label>
                <textarea
                  id="profile-bio"
                  value={bio()}
                  onInput={(event) => setBio(event.currentTarget.value)}
                  rows={3}
                  class="border-input bg-transparent placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-ring/50 w-full rounded-lg border px-3 py-2 text-sm outline-none focus-visible:ring-3 dark:bg-input/30"
                />
              </div>

              <div class="flex items-center gap-3">
                <Button type="submit">Save changes</Button>
                <Show when={saved()}>
                  <span class="text-muted-foreground text-sm" role="status">
                    Saved.
                  </span>
                </Show>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>

      <div class="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-3">
        {PROFILE_STATS.map((stat) => {
          const Icon = stat.icon;
          return (
            <a href={stat.href} class="group block">
              <Card class="transition-colors group-hover:bg-muted/40">
                <CardContent class="flex items-center gap-3">
                  <span class="bg-primary/10 text-primary grid size-9 place-items-center rounded-lg">
                    <Icon class="size-4" />
                  </span>
                  <div>
                    <p class="text-xl leading-tight font-semibold">{stat.value}</p>
                    <p class="text-muted-foreground text-xs">{stat.label}</p>
                  </div>
                </CardContent>
              </Card>
            </a>
          );
        })}
      </div>

      <Card class="mt-6">
        <CardContent class="flex items-center justify-between gap-4">
          <div class="flex items-center gap-3">
            <span class="bg-muted text-muted-foreground grid size-9 place-items-center rounded-lg">
              <MessageIcon class="size-4" />
            </span>
            <div>
              <p class="text-sm font-medium">Session history</p>
              <p class="text-muted-foreground text-xs">
                Review and resume your recent conversations.
              </p>
            </div>
          </div>
          <a
            href="/my_sessions"
            class={buttonVariants({ variant: "outline", size: "sm" })}
          >
            Open sessions
          </a>
        </CardContent>
      </Card>
    </div>
  );
}
