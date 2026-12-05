import { For } from "solid-js";

import { CatalogCard } from "~/components/catalog-card";
import {
  BookIcon,
  BotIcon,
  CompassIcon,
  LayersIcon,
  SlidersIcon,
  SparklesIcon,
} from "~/components/icons";
import { Badge } from "~/components/ui/badge";
import { buttonVariants } from "~/components/ui/button";
import { Card, CardContent } from "~/components/ui/card";
import { CATALOG } from "~/lib/catalog";
import { cn } from "~/lib/utils";

const FEATURES = [
  {
    icon: BotIcon,
    title: "Characters with depth",
    body: "Bots with voices, memories, and boundaries. Start a scene, not a script.",
  },
  {
    icon: BookIcon,
    title: "Worlds that stay consistent",
    body: "Lorebooks keep settings, factions, and continuity at your fingertips.",
  },
  {
    icon: SlidersIcon,
    title: "Tune the writing",
    body: "Presets shape tone, pacing, and length so every reply sounds like you want.",
  },
  {
    icon: LayersIcon,
    title: "Everything in one place",
    body: "Discover, create, and organize characters, worlds, and sessions together.",
  },
];

const STATS = [
  { value: "120k+", label: "characters" },
  { value: "38k+", label: "lorebooks" },
  { value: "9k+", label: "creators" },
];

/** Signed-out marketing page shown at the site root. */
export function LandingPage() {
  return (
    <div>
      <section class="relative overflow-hidden">
        <div
          aria-hidden="true"
          class="from-primary/15 pointer-events-none absolute inset-0 bg-gradient-to-b via-transparent to-transparent"
        />
        <div class="relative mx-auto flex max-w-6xl flex-col items-center px-4 py-20 text-center md:py-28">
          <Badge variant="outline" class="mb-5 gap-1.5">
            <SparklesIcon class="size-3" />
            Now in open beta
          </Badge>
          <h1 class="max-w-3xl text-4xl font-semibold tracking-tight text-balance md:text-6xl">
            Stories worth{" "}
            <span class="text-primary">talking to.</span>
          </h1>
          <p class="text-muted-foreground mt-5 max-w-xl text-base text-pretty md:text-lg">
            Charia brings characters, lorebooks, and writing presets together so
            you can build a world and step inside it.
          </p>
          <div class="mt-8 flex flex-wrap items-center justify-center gap-3">
            <a href="/login" class={cn(buttonVariants({ size: "lg" }), "h-10 px-5")}>
              Get started free
            </a>
            <a
              href="/bots"
              class={cn(
                buttonVariants({ variant: "outline", size: "lg" }),
                "h-10 px-5",
              )}
            >
              Browse characters
            </a>
          </div>

          <dl class="mt-12 grid w-full max-w-lg grid-cols-3 gap-4">
            <For each={STATS}>
              {(stat) => (
                <div class="space-y-1">
                  <dt class="text-muted-foreground text-xs uppercase tracking-wide">
                    {stat.label}
                  </dt>
                  <dd class="text-2xl font-semibold">{stat.value}</dd>
                </div>
              )}
            </For>
          </dl>
        </div>
      </section>

      <section class="mx-auto max-w-6xl px-4 py-12">
        <div class="mb-8 flex items-end justify-between gap-4">
          <div>
            <h2 class="text-xl font-semibold tracking-tight">Built for storytellers</h2>
            <p class="text-muted-foreground mt-1 text-sm">
              Everything you need to start a scene and keep it going.
            </p>
          </div>
        </div>
        <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <For each={FEATURES}>
            {(feature) => {
              const Icon = feature.icon;
              return (
                <Card>
                  <CardContent class="flex flex-col gap-2">
                    <span class="bg-primary/10 text-primary grid size-9 place-items-center rounded-lg">
                      <Icon class="size-4" />
                    </span>
                    <h3 class="font-medium">{feature.title}</h3>
                    <p class="text-muted-foreground text-sm">{feature.body}</p>
                  </CardContent>
                </Card>
              );
            }}
          </For>
        </div>
      </section>

      <section class="mx-auto max-w-6xl px-4 py-12">
        <div class="mb-6 flex items-end justify-between gap-4">
          <div>
            <h2 class="text-xl font-semibold tracking-tight">Popular characters</h2>
            <p class="text-muted-foreground mt-1 text-sm">
              A few favorites the community keeps coming back to.
            </p>
          </div>
          <a
            href="/bots"
            class={cn(
              buttonVariants({ variant: "ghost", size: "sm" }),
              "text-muted-foreground",
            )}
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

      <section class="mx-auto max-w-6xl px-4 pb-20">
        <Card class="bg-primary/5 ring-primary/20">
          <CardContent class="flex flex-col items-center gap-4 py-10 text-center">
            <span class="bg-primary/10 text-primary grid size-10 place-items-center rounded-full">
              <CompassIcon class="size-5" />
            </span>
            <h2 class="text-xl font-semibold tracking-tight">
              Your next world is one prompt away
            </h2>
            <p class="text-muted-foreground max-w-md text-sm">
              Create a character, hook up a lorebook, and start a session in
              minutes.
            </p>
            <a href="/login" class={cn(buttonVariants(), "mt-1")}>
              Create your account
            </a>
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
