import { For, type Component } from "solid-js";

import markUrl from "~/assets/Asset-3charia-logo.svg";
import {
  BookIcon,
  BotIcon,
  DownloadIcon,
  LanguagesIcon,
  LayersIcon,
  SlidersIcon,
  SparklesIcon,
  type IconProps,
} from "~/components/icons";
import { Badge } from "~/components/ui/badge";
import { buttonVariants } from "~/components/ui/button";
import { Card, CardContent } from "~/components/ui/card";
import { cn } from "~/lib/utils";

interface Feature {
  icon: Component<IconProps>;
  title: string;
  body: string;
}

const CAPABILITIES = [
  {
    icon: LanguagesIcon,
    title: "Any language",
    body: "Greet readers in every language your character speaks.",
  },
  {
    icon: DownloadIcon,
    title: "Portable files",
    body: "Import and export bots and lorebooks as plain files.",
  },
  {
    icon: SparklesIcon,
    title: "Free to start",
    body: "Publish your first casts and worlds at no cost.",
  },
];

const FEATURES: Feature[] = [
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
    title: "Tuned to your taste",
    body: "Set genre, tone, and boundaries — then preview the exact prompt a scene runs on.",
  },
  {
    icon: LanguagesIcon,
    title: "Written for your readers",
    body: "Each bot carries greetings per language, so a scene can open in the one they read.",
  },
  {
    icon: DownloadIcon,
    title: "Yours to take with you",
    body: "Export a bot or lorebook to a single file, and bring it back whenever you like.",
  },
  {
    icon: LayersIcon,
    title: "Everything in one place",
    body: "Discover, create, and organize characters, worlds, and sessions together.",
  },
];

/** Signed-out marketing page shown at the site root. */
export function LandingPage() {
  return (
    <div>
      <Hero />
      <Features />
      <CallToAction />
    </div>
  );
}

function Hero() {
  return (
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
          Stories worth <span class="text-primary">talking to.</span>
        </h1>
        <p class="text-muted-foreground mt-5 max-w-xl text-base text-pretty md:text-lg">
          Charia brings characters and lorebooks together so you can build a
          world and step inside it.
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

        <dl class="mt-14 grid w-full max-w-2xl gap-6 sm:grid-cols-3">
          <For each={CAPABILITIES}>
            {(capability) => {
              const Icon = capability.icon;
              return (
                <div class="flex flex-col items-center gap-1.5">
                  <span class="bg-primary/10 text-primary grid size-9 place-items-center rounded-lg">
                    <Icon class="size-4" />
                  </span>
                  <dt class="text-sm font-medium">{capability.title}</dt>
                  <dd class="text-muted-foreground max-w-[15rem] text-xs leading-relaxed">
                    {capability.body}
                  </dd>
                </div>
              );
            }}
          </For>
        </dl>
      </div>
    </section>
  );
}

function Features() {
  return (
    <section class="mx-auto max-w-6xl px-4 py-16">
      <SectionHeading
        title="Built for storytellers"
        description="Everything you need to start a scene and keep it going."
      />
      <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <For each={FEATURES}>{(feature) => <FeatureCard feature={feature} />}</For>
      </div>
    </section>
  );
}

function SectionHeading(props: { title: string; description: string }) {
  return (
    <div class="mb-10">
      <h2 class="text-3xl font-semibold tracking-tight text-balance md:text-4xl">
        {props.title}
      </h2>
      <p class="text-muted-foreground mt-3 max-w-xl text-base text-pretty md:text-lg">
        {props.description}
      </p>
    </div>
  );
}

function FeatureCard(props: { feature: Feature }) {
  const Icon = props.feature.icon;
  return (
    <Card class="transition-colors hover:ring-foreground/20">
      <CardContent class="flex flex-col gap-2">
        <span class="bg-primary/10 text-primary grid size-9 place-items-center rounded-lg">
          <Icon class="size-4" />
        </span>
        <h3 class="text-lg font-semibold">{props.feature.title}</h3>
        <p class="text-muted-foreground text-[15px] leading-relaxed">
          {props.feature.body}
        </p>
      </CardContent>
    </Card>
  );
}

function CallToAction() {
  return (
    <section class="mx-auto max-w-6xl px-4 pb-24">
      <div class="relative overflow-hidden rounded-2xl border bg-card px-6 py-14 text-center">
        <div
          aria-hidden="true"
          class="from-primary/20 pointer-events-none absolute inset-0 bg-gradient-to-br via-transparent to-transparent"
        />
        <div class="relative flex flex-col items-center">
          <img src={markUrl} alt="" class="mb-4 size-14" />
          <h2 class="max-w-xl text-2xl font-semibold tracking-tight text-balance md:text-3xl">
            Your next story starts with a name.
          </h2>
          <p class="text-muted-foreground mt-3 max-w-md text-base text-pretty">
            Create a character, give them a world, and see where the first scene
            goes.
          </p>
          <div class="mt-7 flex flex-wrap items-center justify-center gap-3">
            <a
              href="/login"
              class={cn(buttonVariants({ size: "lg" }), "h-10 px-5")}
            >
              Start for free
            </a>
            <a
              href="/lorebooks"
              class={cn(
                buttonVariants({ variant: "outline", size: "lg" }),
                "h-10 px-5",
              )}
            >
              Explore lorebooks
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
