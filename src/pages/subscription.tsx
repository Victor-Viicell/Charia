import { For, Show, createSignal, onSettled } from "solid-js";

import { CheckIcon } from "~/components/icons";
import { PageHeader } from "~/components/page-header";
import { TierBadge } from "~/components/tier-badge";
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
import {
  INK_TIERS,
  INK_TIER_ORDER,
  getInkTierPricing,
  type BillingPeriod,
} from "~/lib/ink";
import { cn } from "~/lib/utils";

interface PlanDef {
  id: Plan;
  name: string;
  price: number;
  cadence: string;
  description: string;
  features: string[];
  highlighted?: boolean;
  accent?: "popular" | "best";
}

interface CompareRow {
  feature: string;
  values: [string, string, string, string];
}

interface CompareGroup {
  label: string | null;
  rows: CompareRow[];
}

const COMPARE_GROUPS: CompareGroup[] = [
  {
    label: null,
    rows: [
      {
        feature: "Lorebooks & character creation",
        values: ["Full access", "Full access", "Full access", "Full access"],
      },
    ],
  },
  {
    label: "Character presence",
    rows: [
      {
        feature: "Memory depth",
        values: ["Standard", "2x deeper", "4x deeper", "Maximum depth"],
      },
      {
        feature: "Reply expression",
        values: ["Concise", "Expressive", "Rich", "Unrestrained"],
      },
      {
        feature: "Automatic AI recall (summaries)",
        values: ["—", "Included", "Continuous", "Deep continuous"],
      },
      {
        feature: "Pinned memories",
        values: ["10", "25", "50", "Unlimited"],
      },
    ],
  },
  {
    label: "User tools & comfort",
    rows: [
      {
        feature: "User personas",
        values: ["2", "5", "15", "Unlimited"],
      },
      {
        feature: "Chat branches (\"What if?\" forks)",
        values: ["2 per chat", "10 per chat", "Unlimited", "Unlimited"],
      },
      {
        feature: "Swipes per reply",
        values: ["5", "15", "30", "Unlimited"],
      },
    ],
  },
  {
    label: "Ink Well & identity",
    rows: [
      {
        feature: "Ink Well & refill pace",
        values: [
          "Standard",
          "Expanded + Fast",
          "Generous + Faster",
          "Maximum + Rapid",
        ],
      },
      {
        feature: "Profile badge",
        values: ["—", "Starter badge", "Pro badge", "Ultra emblem + glow"],
      },
      {
        feature: "Peak-hour priority access",
        values: ["Standard", "Priority", "Priority", "Top priority"],
      },
    ],
  },
];

const maxMonthlySavingsPct = () => {
  const paid = INK_TIER_ORDER.filter((id) => id !== "free");
  return Math.max(
    ...paid.map((id) => {
      const tier = INK_TIERS[id];
      const monthlyEquivalent = (tier.weeklyPriceUsd * 52) / 12;
      return Math.round((1 - tier.priceUsd / monthlyEquivalent) * 100);
    }),
  );
};

export function SubscriptionPage() {
  const auth = useAuth();
  const [period, setPeriod] = createSignal<BillingPeriod>("monthly");
  const [pending, setPending] = createSignal<{
    plan: Plan;
    period: BillingPeriod;
  } | null>(null);
  const [error, setError] = createSignal<string | null>(null);
  const [busyPlan, setBusyPlan] = createSignal<Plan | null>(null);
  const [portalBusy, setPortalBusy] = createSignal(false);
  const [checkoutReturning, setCheckoutReturning] = createSignal(false);

  const currentPlan = () => auth.user()?.plan ?? "free";
  const currentPeriod = () => auth.user()?.billingPeriod ?? "monthly";

  onSettled(() => {
    const params = new URLSearchParams(window.location.search);
    const checkout = params.get("checkout");
    if (!checkout) return;
    window.history.replaceState({}, "", window.location.pathname);
    if (checkout !== "success") return;
    setCheckoutReturning(true);
    let attempts = 0;
    const poll = async () => {
      attempts += 1;
      await auth.refresh();
      if (auth.user()?.plan === "free" && attempts < 8) {
        setTimeout(() => void poll(), 1200);
      } else {
        setCheckoutReturning(false);
      }
    };
    setTimeout(() => void poll(), 1000);
  });

  const postBilling = async (
    path: string,
    body?: Record<string, unknown>,
  ): Promise<{ url?: string; updated?: boolean; error?: string }> => {
    const response = await fetch(path, {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = (await response.json().catch(() => ({}))) as {
      url?: string;
      updated?: boolean;
      error?: string;
    };
    if (!response.ok) {
      throw new Error(data.error ?? "Billing request failed.");
    }
    return data;
  };

  const plans = (): PlanDef[] =>
    INK_TIER_ORDER.map((id) => {
      const tier = INK_TIERS[id];
      const isFree = id === "free";
      const pricing = getInkTierPricing(id, period());
      return {
        id,
        name: tier.name,
        price: pricing.priceUsd,
        cadence: isFree
          ? "forever"
          : period() === "weekly"
            ? "per week"
            : "per month",
        description: tier.description,
        features: period() === "weekly" ? tier.weeklyFeatures : tier.features,
        highlighted: id === "pro" || id === "ultra",
        accent: id === "pro" ? "popular" : id === "ultra" ? "best" : undefined,
      };
    });

  const isCurrent = (plan: Plan) =>
    currentPlan() === plan &&
    (plan === "free" || currentPeriod() === period());

  const openPortal = async () => {
    setError(null);
    setPortalBusy(true);
    try {
      const data = await postBilling("/api/billing/portal");
      if (data.url) window.location.href = data.url;
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not open the billing portal.",
      );
    } finally {
      setPortalBusy(false);
    }
  };

  const choose = async (plan: Plan) => {
    const billingPeriod: BillingPeriod =
      plan === "free" ? "monthly" : period();
    setError(null);
    setBusyPlan(plan);
    try {
      if (plan === "free") {
        const data = await postBilling("/api/billing/portal");
        if (data.url) {
          window.location.href = data.url;
          return;
        }
        throw new Error("Could not open the billing portal.");
      }
      const data = await postBilling("/api/billing/checkout", {
        plan,
        billingPeriod,
      });
      if (data.url) {
        window.location.href = data.url;
        return;
      }
      await auth.refresh();
      setPending({ plan, period: billingPeriod });
      setTimeout(() => setPending(null), 4000);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not update your plan.",
      );
    } finally {
      setBusyPlan(null);
    }
  };

  return (
    <div>
      <PageHeader
        title="Subscription"
        description="Pick the plan that matches how much you write."
      />

      <div class="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div
          class="bg-muted flex w-full rounded-lg p-1 sm:inline-flex sm:w-auto"
          role="group"
          aria-label="Billing period"
        >
          <button
            type="button"
            aria-pressed={period() === "monthly" ? "true" : "false"}
            onClick={() => setPeriod("monthly")}
            class={cn(
              "flex flex-1 items-center justify-center gap-2 rounded-md px-3 py-1.5 text-sm font-medium transition-colors sm:flex-none",
              period() === "monthly"
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            Monthly
            <span class="bg-primary/10 text-primary rounded-full px-1.5 py-0.5 text-[10px] font-semibold">
              Save up to {maxMonthlySavingsPct()}%
            </span>
          </button>
          <button
            type="button"
            aria-pressed={period() === "weekly" ? "true" : "false"}
            onClick={() => setPeriod("weekly")}
            class={cn(
              "flex-1 rounded-md px-3 py-1.5 text-center text-sm font-medium transition-colors sm:flex-none",
              period() === "weekly"
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            Weekly
          </button>
        </div>
        <Show when={period() === "weekly"}>
          <p class="text-muted-foreground text-xs">
            Weekly plans refill at the same speed but include a smaller Ink Well
            buffer.
          </p>
        </Show>
      </div>

      <Show when={error()}>
        {(message) => (
          <div class="border-destructive/30 bg-destructive/5 text-destructive mb-5 rounded-lg border px-4 py-2.5 text-sm">
            {message()}
          </div>
        )}
      </Show>

      <Show when={checkoutReturning()}>
        <div class="border-primary/30 bg-primary/5 mb-5 rounded-lg border px-4 py-2.5 text-sm">
          Confirming your payment with Stripe…
        </div>
      </Show>

      <Show when={pending()}>
        {(chosen) => (
          <div class="border-primary/30 bg-primary/5 mb-5 rounded-lg border px-4 py-2.5 text-sm">
            Your plan is now{" "}
            <span class="font-medium capitalize">{chosen().plan}</span>
            {chosen().plan !== "free" ? ` (${chosen().period})` : ""}.
          </div>
        )}
      </Show>

      <Show when={currentPlan() !== "free"}>
        <div class="bg-card/60 mb-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-2.5 text-sm">
          <span class="text-muted-foreground">
            You're subscribed to the{" "}
            <span class="font-medium capitalize">{currentPlan()}</span> plan
            ({currentPeriod()}).
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={portalBusy()}
            onClick={() => void openPortal()}
          >
            {portalBusy() ? "Opening…" : "Manage billing"}
          </Button>
        </div>
      </Show>

      <div class="grid gap-4 lg:grid-cols-2 xl:grid-cols-4">
        <For each={plans()}>
          {(plan) => {
            const current = () => isCurrent(plan.id);
            return (
              <Card
                class={cn(
                  "flex flex-col",
                  plan.accent === "popular" &&
                    "ring-primary/50 shadow-primary/10 ring-2 shadow-lg",
                  plan.accent === "best" &&
                    "from-amber-500/5 via-card to-purple-500/5 ring-2 from-10% via-50% to-90% bg-gradient-to-br shadow-lg shadow-amber-500/15 ring-amber-400/60",
                )}
              >
                <CardHeader>
                  <div class="flex items-center justify-between">
                    <TierBadge tier={plan.id} />
                    <Show
                      when={!current()}
                      fallback={<Badge variant="secondary">Current plan</Badge>}
                    >
                      <Show when={plan.accent}>
                        {(accent) => (
                          <Badge
                            variant="default"
                            class={
                              accent() === "best"
                                ? "bg-gradient-to-r from-amber-300 to-yellow-200 text-amber-950"
                                : undefined
                            }
                          >
                            {accent() === "best" ? "Best" : "Most Popular"}
                          </Badge>
                        )}
                      </Show>
                    </Show>
                  </div>
                  <CardTitle
                    class="tier-name-text mt-2 text-lg"
                    data-tier={plan.id}
                  >
                    {plan.name}
                  </CardTitle>
                  <CardDescription>{plan.description}</CardDescription>
                  <div class="mt-2 flex items-baseline gap-1">
                    <span class="text-3xl font-semibold tracking-tight">
                      ${plan.price}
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
                    class={cn(
                      "w-full",
                      plan.accent === "best" &&
                        "bg-amber-300 text-amber-950 hover:bg-amber-300/85",
                    )}
                    variant={
                      current()
                        ? "outline"
                        : plan.highlighted
                          ? "default"
                          : "secondary"
                    }
                    disabled={current() || busyPlan() !== null}
                    onClick={() => void choose(plan.id)}
                  >
                    {current()
                      ? "Your plan"
                      : busyPlan() === plan.id
                        ? "Opening…"
                        : plan.id === "free"
                          ? "Cancel subscription"
                          : `Choose ${plan.name}`}
                  </Button>
                </CardFooter>
              </Card>
            );
          }}
        </For>
      </div>

      <details class="bg-card/40 mt-6 rounded-xl border">
        <summary class="hover:bg-muted/40 cursor-pointer list-none rounded-xl px-4 py-3 text-sm font-medium select-none">
          Compare all features
        </summary>
        <div class="overflow-x-auto border-t">
          <table class="w-full min-w-[46rem] text-sm">
            <thead class="bg-muted/50 text-muted-foreground text-xs uppercase">
              <tr>
                <th class="px-3 py-2 text-left font-medium">Feature</th>
                <th class="px-3 py-2 text-center font-medium">
                  <span class="tier-name-text" data-tier="free">
                    Free
                  </span>
                </th>
                <th class="px-3 py-2 text-center font-medium">
                  <span class="tier-name-text" data-tier="starter">
                    Starter
                  </span>
                </th>
                <th class="px-3 py-2 text-center font-medium">
                  <span class="tier-name-text" data-tier="pro">
                    Pro
                  </span>{" "}
                  · Popular
                </th>
                <th class="px-3 py-2 text-center font-medium">
                  <span class="tier-name-text" data-tier="ultra">
                    Ultra
                  </span>{" "}
                  · Best
                </th>
              </tr>
            </thead>
            <tbody class="divide-y">
              <For each={COMPARE_GROUPS}>
                {(group) => (
                  <>
                    <Show when={group.label}>
                      <tr class="bg-muted/30">
                        <th
                          colspan={5}
                          class="text-muted-foreground px-3 py-2 text-left text-[11px] font-semibold tracking-wide uppercase"
                        >
                          {group.label}
                        </th>
                      </tr>
                    </Show>
                    <For each={group.rows}>
                      {(row) => (
                        <tr>
                          <td class="px-3 py-2 font-medium">{row.feature}</td>
                          <For each={row.values}>
                            {(value) => (
                              <td class="text-muted-foreground px-3 py-2 text-center">
                                {value}
                              </td>
                            )}
                          </For>
                        </tr>
                      )}
                    </For>
                  </>
                )}
              </For>
            </tbody>
          </table>
        </div>
        <p class="text-muted-foreground border-t px-4 py-2 text-xs">
          Same model intelligence on every plan — paid tiers add deeper memory,
          longer replies, and a larger Ink Well. Weekly plans keep the same
          refill speed with a smaller Ink Well buffer.
        </p>
      </details>

      <p class="text-muted-foreground mt-6 text-center text-xs">
        Payments are handled securely by Stripe. Use Manage billing to update
        your payment method or cancel anytime.
      </p>
    </div>
  );
}
