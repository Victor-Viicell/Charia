import { For, Show } from "solid-js";

import { CatalogCard } from "~/components/catalog-card";
import { SupabaseTodos } from "~/components/supabase-todos";
import {
  ArrowRightIcon,
  BellIcon,
  BookIcon,
  BotIcon,
  HeartIcon,
  MessageIcon,
  PlusIcon,
  SparklesIcon,
} from "~/components/icons";
import { Badge } from "~/components/ui/badge";
import { buttonVariants } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { useAuth } from "~/lib/auth";
import { CATALOG } from "~/lib/catalog";
import { cn } from "~/lib/utils";
import { LandingPage } from "~/pages/landing";

const SESSIONS = [
  {
    id: "s-1",
    bot: "Lyra Starweaver",
    preview: "The star chart flickered, and she traced a line you were sure wasn't there yesterday.",
    time: "12 min ago",
  },
  {
    id: "s-2",
    bot: "Captain Vex",
    preview: "\"Okay, new plan. We don't run. We walk very quickly toward the explosion.\"",
    time: "2 hours ago",
  },
  {
    id: "s-3",
    bot: "Professor Fern",
    preview: "The orchid hummed when she watered it. She pretended not to notice you noticing.",
    time: "Yesterday",
  },
];

const QUICK_STATS = [
  { label: "Bots created", value: "12", icon: BotIcon, href: "/my_bots" },
  { label: "Lorebooks", value: "4", icon: BookIcon, href: "/my_lorebooks" },
  { label: "Favorites", value: "27", icon: HeartIcon, href: "/my_favorites" },
  { label: "Sessions", value: "8", icon: MessageIcon, href: "/my_sessions" },
];

/** The signed-in feed. Shared by `/` (when authenticated) and `/home`. */
export function HomeContent() {
  const auth = useAuth();
  const firstName = () => auth.user()?.displayName.split(" ")[0] ?? "there";

  return (
    <div class="space-y-8">
      <header class="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div class="space-y-1">
          <div class="text-muted-foreground flex items-center gap-2 text-sm">
            <SparklesIcon class="text-primary size-4" />
            Your daily dose of story
          </div>
          <h1 class="text-2xl font-semibold tracking-tight">
            Welcome back, {firstName()}
          </h1>
          <p class="text-muted-foreground text-sm">
            Pick up where you left off or start something new.
          </p>
        </div>
        <div class="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap">
          <a href="/create_bot" class={cn(buttonVariants(), "w-full sm:w-auto")}>
            <PlusIcon class="size-4" />
            Create bot
          </a>
          <a
            href="/create_lorebook"
            class={cn(buttonVariants({ variant: "outline" }), "w-full sm:w-auto")}
          >
            <BookIcon class="size-4" />
            New lorebook
          </a>
        </div>
      </header>

      <div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <For each={QUICK_STATS}>
          {(stat) => {
            const Icon = stat.icon;
            return (
              <a href={stat.href} class="group block">
                <Card class="transition-colors group-hover:bg-muted/40">
                  <CardContent class="flex items-center gap-3 py-1">
                    <span class="bg-primary/10 text-primary grid size-9 place-items-center rounded-lg">
                      <Icon class="size-4" />
                    </span>
                    <div>
                      <p class="text-xl leading-tight font-semibold">{stat.value}</p>
                      <p class="text-muted-foreground text-xs">{stat.label}</p>
                    </div>
                    <ArrowRightIcon class="text-muted-foreground ml-auto size-4 opacity-0 transition-opacity group-hover:opacity-100" />
                  </CardContent>
                </Card>
              </a>
            );
          }}
        </For>
      </div>

      <section class="space-y-4">
        <div class="flex items-end justify-between gap-4">
          <div>
            <h2 class="font-semibold tracking-tight">Recommended for you</h2>
            <p class="text-muted-foreground text-sm">
              Based on the stories you keep coming back to.
            </p>
          </div>
          <a
            href="/bots"
            class={cn(buttonVariants({ variant: "ghost", size: "sm" }), "text-muted-foreground")}
          >
            View all
          </a>
        </div>
        <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <For each={CATALOG.bots.slice(0, 3)}>
            {(item) => <CatalogCard item={item} kind="bots" />}
          </For>
        </div>
      </section>

      <div class="grid gap-6 lg:grid-cols-3">
        <section class="space-y-3 lg:col-span-2">
          <div class="flex items-end justify-between gap-4">
            <h2 class="font-semibold tracking-tight">Continue a session</h2>
            <a
              href="/my_sessions"
              class={cn(buttonVariants({ variant: "ghost", size: "sm" }), "text-muted-foreground")}
            >
              All sessions
            </a>
          </div>
          <div class="space-y-2">
            <For each={SESSIONS}>
              {(session) => (
                <a
                  href="/my_sessions"
                  class="hover:bg-muted/50 group flex items-center gap-3 rounded-lg border p-3 transition-colors"
                >
                  <span class="bg-muted text-muted-foreground grid size-9 shrink-0 place-items-center rounded-lg">
                    <MessageIcon class="size-4" />
                  </span>
                  <div class="min-w-0 flex-1">
                    <div class="flex items-center gap-2">
                      <p class="truncate text-sm font-medium">{session.bot}</p>
                      <span class="text-muted-foreground text-xs whitespace-nowrap">
                        {session.time}
                      </span>
                    </div>
                    <p class="text-muted-foreground truncate text-sm">
                      {session.preview}
                    </p>
                  </div>
                  <ArrowRightIcon class="text-muted-foreground size-4 shrink-0 transition-transform group-hover:translate-x-0.5" />
                </a>
              )}
            </For>
          </div>
        </section>

        <section class="space-y-3">
          <div class="flex items-end justify-between gap-4">
            <h2 class="font-semibold tracking-tight">Trending</h2>
            <a
              href="/leaderboard"
              class={cn(buttonVariants({ variant: "ghost", size: "sm" }), "text-muted-foreground")}
            >
              Leaderboard
            </a>
          </div>
          <Card>
            <CardContent class="space-y-3">
              <For each={CATALOG.bots.slice(0, 4)}>
                {(item, index) => (
                  <a
                    href={`/bots/${item.id}`}
                    class="hover:text-primary flex items-center gap-3 text-sm transition-colors"
                  >
                    <span class="text-muted-foreground w-4 text-right tabular-nums">
                      {index() + 1}
                    </span>
                    <span class="truncate">{item.title}</span>
                    <span class="text-muted-foreground ml-auto shrink-0 text-xs">
                      {item.meta}
                    </span>
                  </a>
                )}
              </For>
            </CardContent>
          </Card>

          <Card>
            <CardHeader class="pb-0">
              <CardTitle class="flex items-center gap-2 text-sm">
                <BellIcon class="size-4" />
                Notifications
                <Badge variant="secondary" class="ml-auto">
                  3 new
                </Badge>
              </CardTitle>
            </CardHeader>
            <CardContent class="space-y-2 text-sm">
              <p class="text-muted-foreground">
                <span class="text-foreground font-medium">@grimoire</span> published
                The Hollow King update.
              </p>
              <p class="text-muted-foreground">
                Your lorebook{" "}
                <span class="text-foreground font-medium">Aetheria Atlas</span> was
                featured.
              </p>
              <a href="/notifications" class="text-primary inline-flex items-center gap-1 text-sm hover:underline">
                See all
                <ArrowRightIcon class="size-3" />
              </a>
            </CardContent>
          </Card>
        </section>
      </div>

      <section class="space-y-4">
        <div class="flex items-end justify-between gap-4">
          <div>
            <h2 class="font-semibold tracking-tight">Explore lorebooks</h2>
            <p class="text-muted-foreground text-sm">
              Worlds you can drop any character into.
            </p>
          </div>
          <a
            href="/lorebooks"
            class={cn(buttonVariants({ variant: "ghost", size: "sm" }), "text-muted-foreground")}
          >
            Browse all
          </a>
        </div>
        <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <For each={CATALOG.lorebooks.slice(0, 3)}>
            {(item) => <CatalogCard item={item} kind="lorebooks" />}
          </For>
        </div>
      </section>

      <SupabaseTodos />
    </div>
  );
}

/** Canonical `/home` page. */
export function HomePage() {
  return <HomeContent />;
}

/** Site root: landing page when signed out, the feed when signed in. */
export function IndexPage() {
  const auth = useAuth();
  return (
    <Show when={auth.isAuthenticated()} fallback={<LandingPage />}>
      <HomeContent />
    </Show>
  );
}
