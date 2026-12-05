import { For, Show, createSignal } from "solid-js";
import { type JSX } from "@solidjs/web";

import {
  CheckIcon,
  CrownIcon,
  LayersIcon,
  SparklesIcon,
  type IconProps,
} from "~/components/icons";
import { PageHeader } from "~/components/page-header";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
import { useAuth, type Plan } from "~/lib/auth";
import { cn } from "~/lib/utils";

interface PlanDef {
  id: Plan;
  name: string;
  price: string;
  cadence: string;
  description: string;
  features: string[];
  icon: (props: IconProps) => JSX.Element;
  highlighted?: boolean;
}

const PLANS: PlanDef[] = [
  {
    id: "free",
    name: "Free",
    price: "$0",
    cadence: "forever",
    description: "Everything you need to start a story.",
    icon: SparklesIcon,
    features: [
      "Unlimited public bots",
      "3 lorebooks",
      "Community presets",
      "Standard generation speed",
    ],
  },
  {
    id: "plus",
    name: "Plus",
    price: "$8",
    cadence: "per month",
    description: "For regulars who want more room to write.",
    icon: CrownIcon,
    highlighted: true,
    features: [
      "Everything in Free",
      "Unlimited lorebooks",
      "Priority generation",
      "Private sessions",
      "Custom presets",
    ],
  },
  {
    id: "pro",
    name: "Pro",
    price: "$20",
    cadence: "per month",
    description: "For creators publishing worlds at scale.",
    icon: LayersIcon,
    features: [
      "Everything in Plus",
      "Creator analytics",
      "Early access features",
      "Bulk lorebook tools",
      "Priority support",
    ],
  },
];

export function SubscriptionPage() {
  const auth = useAuth();
  const [pending, setPending] = createSignal<Plan | null>(null);

  const currentPlan = () => auth.user()?.plan ?? "free";

  const choose = (plan: Plan) => {
    auth.updateProfile({ plan });
    setPending(plan);
    setTimeout(() => setPending(null), 2500);
  };

  return (
    <div>
      <PageHeader
        title="Subscription"
        description="Pick the plan that matches how much you write."
      />

      <Show when={pending()}>
        {(plan) => (
          <div class="border-primary/30 bg-primary/5 mb-5 rounded-lg border px-4 py-2.5 text-sm">
            You're now on the{" "}
            <span class="font-medium capitalize">{plan()}</span> plan. (Demo —
            no payment was taken.)
          </div>
        )}
      </Show>

      <div class="grid gap-4 lg:grid-cols-3">
        <For each={PLANS}>
          {(plan) => {
            const Icon = plan.icon;
            const isCurrent = () => currentPlan() === plan.id;
            return (
              <Card
                class={cn(
                  "flex flex-col",
                  plan.highlighted && "ring-primary/40",
                )}
              >
                <CardHeader>
                  <div class="flex items-center justify-between">
                    <span class="bg-primary/10 text-primary grid size-9 place-items-center rounded-lg">
                      <Icon class="size-4" />
                    </span>
                    <Show when={isCurrent()}>
                      <Badge variant="secondary">Current plan</Badge>
                    </Show>
                  </div>
                  <CardTitle class="mt-2 text-lg">{plan.name}</CardTitle>
                  <CardDescription>{plan.description}</CardDescription>
                  <div class="mt-2 flex items-baseline gap-1">
                    <span class="text-3xl font-semibold tracking-tight">
                      {plan.price}
                    </span>
                    <span class="text-muted-foreground text-sm">
                      {plan.cadence}
                    </span>
                  </div>
                </CardHeader>

                <CardContent class="flex-1">
                  <ul class="space-y-2 text-sm">
                    <For each={plan.features}>
                      {(feature) => (
                        <li class="flex items-start gap-2">
                          <CheckIcon class="text-primary mt-0.5 size-4 shrink-0" />
                          <span>{feature}</span>
                        </li>
                      )}
                    </For>
                  </ul>
                </CardContent>

                <CardFooter>
                  <Button
                    class="w-full"
                    variant={isCurrent() ? "outline" : plan.highlighted ? "default" : "secondary"}
                    disabled={isCurrent()}
                    onClick={() => choose(plan.id)}
                  >
                    {isCurrent() ? "Your plan" : `Choose ${plan.name}`}
                  </Button>
                </CardFooter>
              </Card>
            );
          }}
        </For>
      </div>

      <p class="text-muted-foreground mt-6 text-center text-xs">
        Plan changes in this demo are stored locally and do not involve payment.
      </p>
    </div>
  );
}
