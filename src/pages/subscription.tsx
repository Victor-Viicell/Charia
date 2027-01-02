import { For, Show, createSignal, onSettled } from "solid-js";

import { ConfirmDialog } from "~/components/confirm-dialog";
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
  INK_REFILL_PACKS,
  INK_REFILL_PACK_ORDER,
  INK_TIERS,
  INK_TIER_ORDER,
  formatInkDrops,
  getInkTierPricing,
  type BillingPeriod,
  type InkRefillPackId,
} from "~/lib/ink";
import { inkState, refreshInk } from "~/lib/ink-store";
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

interface BillingInvoice {
  id: string;
  number: string | null;
  status: string | null;
  amountPaid: number;
  currency: string;
  created: number;
  hostedInvoiceUrl: string | null;
  invoicePdf: string | null;
}

interface BillingSummary {
  plan: Plan;
  billingPeriod: BillingPeriod;
  cancelAtPeriodEnd: boolean;
  currentPeriodEnd: string | null;
  status: string | null;
  paymentMethod: {
    brand: string;
    last4: string;
    expMonth: number;
    expYear: number;
  } | null;
  invoices: BillingInvoice[];
}

const formatMoney = (amount: number, currency: string) =>
  new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: currency.toUpperCase(),
  }).format(amount / 100);

const formatInvoiceDate = (unix: number) =>
  new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(
    new Date(unix * 1000),
  );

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
        feature: "Story memory (context window)",
        values: [
          "8,000 tokens",
          "16,000 tokens",
          "32,000 tokens",
          "60,000 tokens",
        ],
      },
      {
        feature: "Reply length (max output)",
        values: [
          "250 tokens",
          "350 tokens",
          "450 tokens",
          "500 tokens",
        ],
      },
      {
        feature: "Automatic AI recall (summaries)",
        values: ["—", "Included", "Continuous", "Deep continuous"],
      },
      {
        feature: "Pinned memories (per chat)",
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
  const [resuming, setResuming] = createSignal(false);
  const [cancelDialogOpen, setCancelDialogOpen] = createSignal(false);
  const [checkoutReturning, setCheckoutReturning] = createSignal(false);
  const [summary, setSummary] = createSignal<BillingSummary | null>(null);
  const [summaryError, setSummaryError] = createSignal<string | null>(null);
  const [inkNotice, setInkNotice] = createSignal<string | null>(null);
  const [inkError, setInkError] = createSignal<string | null>(null);
  const [inkBusy, setInkBusy] = createSignal<InkRefillPackId | null>(null);
  const [pendingUpgrade, setPendingUpgrade] = createSignal<{
    plan: Plan;
    period: BillingPeriod;
    amountDue: number | null;
    currency: string | null;
  } | null>(null);
  const [pendingDowngrade, setPendingDowngrade] = createSignal<{
    plan: Plan;
    period: BillingPeriod;
    effectiveAt: string | null;
  } | null>(null);
  const paymentIssue = () => {
    const status = summary()?.status;
    return status === "past_due" || status === "unpaid";
  };

  const currentPlan = () => auth.user()?.plan ?? "free";
  const currentPeriod = () => auth.user()?.billingPeriod ?? "monthly";
  const cancelScheduled = () =>
    currentPlan() !== "free" && Boolean(auth.user()?.cancelAtPeriodEnd);
  const planEndLabel = () => {
    const iso = auth.user()?.planPeriodEnd;
    if (!iso) return null;
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return null;
    return new Intl.DateTimeFormat(undefined, { dateStyle: "long" }).format(
      date,
    );
  };
  const pendingPlanName = () => {
    const plan = auth.user()?.pendingPlan;
    return plan ? INK_TIERS[plan].name : null;
  };
  const pendingEffectiveLabel = () => {
    const iso = auth.user()?.pendingPlanEffectiveAt;
    if (!iso) return planEndLabel();
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return planEndLabel();
    return new Intl.DateTimeFormat(undefined, { dateStyle: "long" }).format(
      date,
    );
  };

  const loadSummary = async () => {
    try {
      const response = await fetch("/api/billing/summary", {
        credentials: "include",
      });
      const data = (await response.json().catch(() => ({}))) as {
        billing?: BillingSummary;
        error?: string;
      };
      if (!response.ok) {
        throw new Error(data.error ?? "Could not load billing details.");
      }
      setSummary(data.billing ?? null);
      setSummaryError(null);
      // The summary endpoint reconciles local state with Stripe; refresh the
      // session so plan/cancellation/pending info matches.
      await auth.refresh();
    } catch (cause) {
      setSummaryError(
        cause instanceof Error
          ? cause.message
          : "Could not load billing details.",
      );
    }
  };

  onSettled(() => {
    void loadSummary();
    void refreshInk();
    const params = new URLSearchParams(window.location.search);
    const checkout = params.get("checkout");
    const ink = params.get("ink");
    const targetPlan = params.get("plan");
    const targetPeriod = params.get("period");
    if (checkout || ink || targetPlan || targetPeriod) {
      window.history.replaceState({}, "", window.location.pathname);
    }
    if (ink === "success") {
      setInkNotice(
        "Ink Refill added to your Ink Well. It may take a moment to appear.",
      );
      setTimeout(() => void refreshInk(), 1200);
      setTimeout(() => void refreshInk(), 3500);
    }
    if (checkout !== "success") return;
    setCheckoutReturning(true);
    const checkoutComplete = () => {
      const account = auth.user();
      if (!account) return false;
      if (targetPlan) {
        return (
          account.plan === targetPlan &&
          (!targetPeriod || account.billingPeriod === targetPeriod)
        );
      }
      return account.plan !== "free";
    };
    let attempts = 0;
    const poll = async () => {
      attempts += 1;
      await auth.refresh();
      if (!checkoutComplete() && attempts < 10) {
        setTimeout(() => void poll(), 1200);
      } else {
        setCheckoutReturning(false);
        await Promise.all([loadSummary(), refreshInk()]);
      }
    };
    setTimeout(() => void poll(), 1000);
  });

  const postBilling = async (
    path: string,
    body?: Record<string, unknown>,
  ): Promise<{
    url?: string;
    updated?: boolean;
    scheduled?: boolean;
    plan?: string;
    period?: string;
    effectiveAt?: string;
    change?: string;
    amountDue?: number | null;
    currency?: string | null;
    billing?: {
      change?: string;
      amountDue?: number | null;
      currency?: string | null;
      effectiveAt?: string | null;
    };
    error?: string;
  }> => {
    const response = await fetch(path, {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = (await response.json().catch(() => ({}))) as {
      url?: string;
      updated?: boolean;
      scheduled?: boolean;
      plan?: string;
      period?: string;
      effectiveAt?: string;
      change?: string;
      amountDue?: number | null;
      currency?: string | null;
      billing?: {
        change?: string;
        amountDue?: number | null;
        currency?: string | null;
        effectiveAt?: string | null;
      };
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
      await auth.refresh();
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not open the billing portal.",
      );
    } finally {
      setPortalBusy(false);
    }
  };

  const buyInk = async (packId: InkRefillPackId) => {
    setInkError(null);
    setInkBusy(packId);
    try {
      const data = await postBilling("/api/billing/ink-refill", {
        pack: packId,
      });
      if (data.url) {
        window.location.href = data.url;
        return;
      }
      throw new Error("Could not start the Ink Refill checkout.");
    } catch (cause) {
      setInkError(
        cause instanceof Error
          ? cause.message
          : "Could not start the Ink Refill checkout.",
      );
    } finally {
      setInkBusy(null);
    }
  };

  const cancelPlan = async () => {
    await postBilling("/api/billing/cancel");
    await auth.refresh();
    await loadSummary();
  };

  const resumePlan = async () => {
    setError(null);
    setResuming(true);
    try {
      await postBilling("/api/billing/resume");
      await auth.refresh();
      await loadSummary();
    } catch (cause) {
      await auth.refresh();
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not resume your plan.",
      );
    } finally {
      setResuming(false);
    }
  };

  const applyPlanChange = async (plan: Plan, billingPeriod: BillingPeriod) => {
    setBusyPlan(plan);
    try {
      const data = await postBilling("/api/billing/checkout", {
        plan,
        billingPeriod,
      });
      if (data.url) {
        window.location.href = data.url;
        return;
      }
      await auth.refresh();
      await loadSummary();
      if (!data.scheduled) {
        setPending({ plan, period: billingPeriod });
        setTimeout(() => setPending(null), 4000);
      }
    } catch (cause) {
      await auth.refresh();
      setError(
        cause instanceof Error ? cause.message : "Could not update your plan.",
      );
      throw cause;
    } finally {
      setBusyPlan(null);
    }
  };

  const choose = async (plan: Plan, periodOverride?: BillingPeriod) => {
    if (plan === "free") {
      setCancelDialogOpen(true);
      return;
    }
    const billingPeriod: BillingPeriod = periodOverride ?? period();
    setError(null);
    if (currentPlan() !== "free") {
      setBusyPlan(plan);
      try {
        const preview = await postBilling("/api/billing/preview-change", {
          plan,
          billingPeriod,
        });
        const change = preview.change ?? preview.billing?.change;
        if (change === "upgrade") {
          setPendingUpgrade({
            plan,
            period: billingPeriod,
            amountDue: preview.amountDue ?? preview.billing?.amountDue ?? null,
            currency: preview.currency ?? preview.billing?.currency ?? null,
          });
          return;
        }
        if (change === "downgrade") {
          setPendingDowngrade({
            plan,
            period: billingPeriod,
            effectiveAt:
              preview.effectiveAt ?? preview.billing?.effectiveAt ?? null,
          });
          return;
        }
      } catch (cause) {
        await auth.refresh();
        setError(
          cause instanceof Error
            ? cause.message
            : "Could not preview the plan change.",
        );
        return;
      } finally {
        setBusyPlan(null);
      }
    }
    try {
      await applyPlanChange(plan, billingPeriod);
    } catch {
      // Error banner is already set by applyPlanChange.
    }
  };

  return (
    <div>
      <PageHeader
        title="Subscription"
        description="Pick the plan that matches how much you write."
      />

      <Show when={paymentIssue()}>
        <div class="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-400/50 bg-amber-500/10 px-4 py-2.5 text-sm">
          <span class="font-medium text-amber-700 dark:text-amber-300">
            Your last payment failed. Update your payment method to keep your
            plan active.
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={portalBusy()}
            onClick={() => void openPortal()}
          >
            {portalBusy() ? "Opening…" : "Update payment method"}
          </Button>
        </div>
      </Show>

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

      <Show when={inkNotice()}>
        {(message) => (
          <div class="border-primary/30 bg-primary/5 mb-5 rounded-lg border px-4 py-2.5 text-sm">
            {message()}
          </div>
        )}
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
        <div
          class={cn(
            "mb-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-2.5 text-sm",
            cancelScheduled() || pendingPlanName()
              ? "border-amber-400/40 bg-amber-500/5"
              : "bg-card/60",
          )}
        >
          <div>
            <div class="text-muted-foreground">
              You're subscribed to the{" "}
              <span class="font-medium capitalize">{currentPlan()}</span> plan
              ({currentPeriod()}).
            </div>
            <Show
              when={cancelScheduled()}
              fallback={
                <Show
                  when={pendingPlanName()}
                  fallback={
                    <Show when={planEndLabel()}>
                      {(label) => (
                        <div class="text-muted-foreground text-xs">
                          Renews on {label()}.
                        </div>
                      )}
                    </Show>
                  }
                >
                  <div class="text-xs font-medium text-amber-600 dark:text-amber-400">
                    Downgrades to {pendingPlanName()} on{" "}
                    {pendingEffectiveLabel() ?? "your next renewal"}. You keep{" "}
                    {INK_TIERS[currentPlan()].name} until then.
                  </div>
                </Show>
              }
            >
              <div class="text-xs font-medium text-amber-600 dark:text-amber-400">
                Canceled
                <Show when={planEndLabel()}>
                  {(label: () => string) => (
                    <> — you keep access until {label()}</>
                  )}
                </Show>
                . You won't be charged again.
              </div>
            </Show>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <Show
              when={cancelScheduled()}
              fallback={
                <Show
                  when={pendingPlanName()}
                  fallback={
                    <Button
                      variant="destructive"
                      size="sm"
                      disabled={busyPlan() !== null || portalBusy()}
                      onClick={() => setCancelDialogOpen(true)}
                    >
                      Cancel plan
                    </Button>
                  }
                >
                  <Button
                    variant="default"
                    size="sm"
                    disabled={resuming() || portalBusy()}
                    onClick={() => void resumePlan()}
                  >
                    {resuming() ? "Updating…" : "Keep current plan"}
                  </Button>
                </Show>
              }
            >
              <Button
                variant="default"
                size="sm"
                disabled={resuming() || portalBusy()}
                onClick={() => void resumePlan()}
              >
                {resuming() ? "Reactivating…" : "Reactivate"}
              </Button>
            </Show>
            <Button
              variant="outline"
              size="sm"
              disabled={portalBusy()}
              onClick={() => void openPortal()}
            >
              {portalBusy() ? "Opening…" : "Update payment method"}
            </Button>
          </div>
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
                      fallback={
                        <Badge variant="secondary">
                          {cancelScheduled()
                            ? planEndLabel()
                              ? `Ends ${planEndLabel()}`
                              : "Cancels soon"
                            : "Current plan"}
                        </Badge>
                      }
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
                    disabled={
                      current() ||
                      busyPlan() !== null ||
                      (plan.id === "free" && cancelScheduled())
                    }
                    onClick={() => void choose(plan.id)}
                  >
                    {current()
                      ? "Your plan"
                      : busyPlan() === plan.id
                        ? "Opening…"
                        : plan.id === "free"
                          ? cancelScheduled()
                            ? "Cancels at period end"
                            : "Cancel subscription"
                          : `Choose ${plan.name}`}
                  </Button>
                </CardFooter>
              </Card>
            );
          }}
        </For>
      </div>

      <details id="ink-refill" class="bg-card/40 mt-6 rounded-xl border">
        <summary class="hover:bg-muted/40 cursor-pointer list-none rounded-xl px-4 py-3 text-sm font-medium select-none">
          Need more Ink? Refill packs
        </summary>
        <div class="space-y-3 border-t px-4 py-4">
          <p class="text-muted-foreground text-xs">
            One-time top-ups for long sessions.
          </p>
          <Show when={inkState()}>
            {(ink) => (
              <p class="text-muted-foreground text-xs">
                Balance: {formatInkDrops(ink().balance)} /{" "}
                {formatInkDrops(ink().capacity)} drops
              </p>
            )}
          </Show>
          <div class="grid gap-3 sm:grid-cols-2">
            <For each={INK_REFILL_PACK_ORDER}>
              {(packId) => {
                const pack = INK_REFILL_PACKS[packId];
                return (
                  <div class="bg-background/60 flex flex-col gap-2 rounded-lg border p-3">
                    <div class="flex items-baseline justify-between gap-2">
                      <span class="text-sm font-semibold">{pack.name}</span>
                      <span class="text-sm font-semibold tabular-nums">
                        ${pack.priceUsd.toFixed(2)}
                      </span>
                    </div>
                    <p class="text-muted-foreground text-xs">
                      {pack.description}
                    </p>
                    <Button
                      variant={packId === "vial" ? "secondary" : "outline"}
                      size="sm"
                      class="mt-auto"
                      disabled={inkBusy() !== null}
                      onClick={() => void buyInk(packId)}
                    >
                      {inkBusy() === packId
                        ? "Opening…"
                        : `Buy ${pack.name}`}
                    </Button>
                  </div>
                );
              }}
            </For>
          </div>
          <Show when={inkError()}>
            {(message) => (
              <p class="text-destructive text-xs">{message()}</p>
            )}
          </Show>
        </div>
      </details>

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

      <Show when={summaryError()}>
        {(message) => (
          <p class="text-destructive mt-4 text-xs">{message()}</p>
        )}
      </Show>

      <Show
        when={
          currentPlan() !== "free" || (summary()?.invoices.length ?? 0) > 0
        }
      >
        <div class="mt-6 grid gap-4 md:grid-cols-2">
          <div class="bg-card/40 rounded-xl border p-4">
            <h3 class="text-sm font-semibold">Payment method</h3>
            <Show
              when={summary()?.paymentMethod}
              fallback={
                <p class="text-muted-foreground mt-2 text-sm">
                  {summary()
                    ? "No payment method on file."
                    : "Loading billing details…"}
                </p>
              }
            >
              {(method) => (
                <p class="text-muted-foreground mt-2 text-sm">
                  <span class="text-foreground font-medium capitalize">
                    {method().brand}
                  </span>{" "}
                  •••• {method().last4} · expires{" "}
                  {String(method().expMonth).padStart(2, "0")}/
                  {method().expYear}
                </p>
              )}
            </Show>
          </div>

          <div class="bg-card/40 rounded-xl border p-4">
            <h3 class="text-sm font-semibold">Invoices</h3>
            <Show
              when={(summary()?.invoices.length ?? 0) > 0}
              fallback={
                <p class="text-muted-foreground mt-2 text-sm">
                  No invoices yet.
                </p>
              }
            >
              <ul class="mt-2 space-y-2 text-sm">
                <For each={summary()?.invoices ?? []}>
                  {(invoice) => (
                    <li class="flex items-center justify-between gap-3">
                      <div>
                        <div>{formatInvoiceDate(invoice.created)}</div>
                        <div class="text-muted-foreground text-xs capitalize">
                          {invoice.status ?? "unknown"}
                          {invoice.number ? ` · ${invoice.number}` : ""}
                        </div>
                      </div>
                      <div class="flex items-center gap-3">
                        <span>
                          {formatMoney(invoice.amountPaid, invoice.currency)}
                        </span>
                        <Show
                          when={invoice.hostedInvoiceUrl || invoice.invoicePdf}
                        >
                          <a
                            href={
                              (invoice.hostedInvoiceUrl ?? invoice.invoicePdf) ??
                              undefined
                            }
                            target="_blank"
                            rel="noreferrer"
                            class="text-primary text-xs hover:underline"
                          >
                            View
                          </a>
                        </Show>
                      </div>
                    </li>
                  )}
                </For>
              </ul>
            </Show>
          </div>
        </div>
      </Show>

      <p class="text-muted-foreground mt-6 text-center text-xs">
        Payments are processed securely by Stripe. Cancel, resume, or switch
        plans here; card details are updated through Stripe's secure portal.
      </p>

      <Show when={pendingUpgrade()}>
        {(upgrade) => (
          <ConfirmDialog
            open={true}
            onOpenChange={(open) => {
              if (!open) setPendingUpgrade(null);
            }}
            title={`Upgrade to ${INK_TIERS[upgrade().plan].name}?`}
            description={
              <Show
                when={upgrade().amountDue}
                fallback={
                  <>
                    You'll be charged the prorated difference today and unlock{" "}
                    {INK_TIERS[upgrade().plan].name} immediately. Your remaining
                    Ink is kept as a bonus on top of the new tier's Ink Well.
                  </>
                }
              >
                {(amount) => (
                  <>
                    You'll be charged{" "}
                    <span class="text-foreground font-semibold">
                      {formatMoney(amount(), upgrade().currency ?? "usd")}
                    </span>{" "}
                    today and unlock {INK_TIERS[upgrade().plan].name}{" "}
                    immediately. Your remaining Ink is kept as a bonus on top
                    of the new tier's Ink Well.
                  </>
                )}
              </Show>
            }
            confirmLabel="Upgrade now"
            busyLabel="Upgrading…"
            cancelLabel="Not now"
            variant="default"
            icon={<CheckIcon class="size-5" />}
            onConfirm={async () => {
              await applyPlanChange(upgrade().plan, upgrade().period);
            }}
          />
        )}
      </Show>

      <Show when={pendingDowngrade()}>
        {(downgrade) => {
          const effectiveLabel = () => {
            const iso = downgrade().effectiveAt;
            return iso
              ? new Date(iso).toLocaleDateString(undefined, {
                  month: "long",
                  day: "numeric",
                  year: "numeric",
                })
              : null;
          };
          return (
            <ConfirmDialog
              open={true}
              onOpenChange={(open) => {
                if (!open) setPendingDowngrade(null);
              }}
              title={`Switch to ${INK_TIERS[downgrade().plan].name}?`}
              description={
                <>
                  Your plan will change to {INK_TIERS[downgrade().plan].name}{" "}
                  {downgrade().period === "weekly" ? "weekly" : "monthly"} on{" "}
                  {effectiveLabel() ?? "your next renewal"}. You'll keep{" "}
                  {INK_TIERS[currentPlan()]?.name ?? "your current plan"} until
                  then, and you won't be charged the difference.
                </>
              }
              confirmLabel="Schedule change"
              busyLabel="Scheduling…"
              cancelLabel="Keep current plan"
              variant="default"
              icon={<CheckIcon class="size-5" />}
              onConfirm={async () => {
                await applyPlanChange(
                  downgrade().plan,
                  downgrade().period,
                );
              }}
            />
          );
        }}
      </Show>

      <ConfirmDialog
        open={cancelDialogOpen()}
        onOpenChange={setCancelDialogOpen}
        title={`Cancel ${INK_TIERS[currentPlan()]?.name ?? "your"} plan?`}
        description={
          <>
            You'll keep access until{" "}
            {planEndLabel() ?? "the end of your current billing period"}. You
            won't be charged again unless you reactivate.
          </>
        }
        confirmLabel="Cancel plan"
        busyLabel="Canceling…"
        cancelLabel="Keep plan"
        onConfirm={async () => {
          await cancelPlan();
        }}
      />
    </div>
  );
}
