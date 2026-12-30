import { For, Show, createEffect, createMemo, createSignal } from "solid-js";

import { ConfirmDialog } from "~/components/confirm-dialog";
import { NumberField } from "~/components/number-field";
import { PageHeader } from "~/components/page-header";
import { SectionLabel } from "~/components/section-label";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
import { adminEmails, isAdminEmail } from "~/lib/admin";
import { useAuth } from "~/lib/auth";
import {
  INK_TIERS,
  INK_TIER_ORDER,
  RATE_CACHE_HIT_INPUT_1M,
  RATE_CACHE_MISS_INPUT_1M,
  RATE_OUTPUT_1M,
  type BillingPeriod,
  type InkTierId,
} from "~/lib/ink";
import {
  billingPeriodDays,
  createChatSimState,
  createDefaultInkTestState,
  defaultTierValues,
  formatDrops,
  formatInt,
  formatPct,
  formatPreciseUsd,
  formatUsd,
  loadInkTestState,
  repliesPerDayForScenario,
  runChatSimRequests,
  saveInkTestState,
  simulateInkTier,
  tierValuesForPeriod,
  type ChatSimState,
  type InkTestScenario,
  type InkTestState,
  type InkTestTierValues,
} from "~/lib/ink-test";
import { cn } from "~/lib/utils";

function StatCard(props: { label: string; value: string; detail?: string }) {
  return (
    <Card size="sm">
      <CardContent>
        <p class="text-muted-foreground text-xs font-medium tracking-wide uppercase">
          {props.label}
        </p>
        <p class="mt-1 text-xl font-semibold tabular-nums">{props.value}</p>
        <Show when={props.detail}>
          <p class="text-muted-foreground mt-1 text-xs">{props.detail}</p>
        </Show>
      </CardContent>
    </Card>
  );
}

function MetricRow(props: {
  label: string;
  value: string;
  class?: string;
}) {
  return (
    <div class="flex items-center justify-between gap-3">
      <dt class="text-muted-foreground">{props.label}</dt>
      <dd class={cn("font-medium tabular-nums", props.class)}>
        {props.value}
      </dd>
    </div>
  );
}

const CHAT_FILLER = [
  "The lantern",
  "flickered",
  "across",
  "the rain-slick",
  "cobblestones",
  "while",
  "a distant",
  "bell",
  "marked",
  "the hour",
  "and the",
  "wind",
  "carried",
  "old secrets",
  "through",
  "the narrow",
  "streets",
  "of the",
  "lower ward",
  "before",
  "anyone",
  "could answer",
  "or look away",
];

const CHAT_RENDER_WINDOW = 80;

function chatPreview(
  role: "user" | "assistant",
  tokens: number,
  index: number,
): string {
  if (tokens <= 8) {
    return role === "user" ? "A very short message." : "A very short reply.";
  }
  const wordCount = Math.min(28, Math.max(5, Math.round(tokens / 5)));
  const words: string[] = [];
  for (let word = 0; word < wordCount; word += 1) {
    const offset = index * 11 + word + (role === "user" ? 3 : 0);
    words.push(CHAT_FILLER[offset % CHAT_FILLER.length] ?? "…");
  }
  const text = words.join(" ");
  return tokens > wordCount * 5 ? `${text}…` : text;
}

function formatWaitSeconds(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined) {
    return "lower context or upgrade tier";
  }
  if (seconds < 60) return `${Math.max(1, Math.ceil(seconds))}s`;
  return `${Math.ceil(seconds / 60)} min`;
}

function formatDurationMs(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return "0m";
  const minutes = ms / 60_000;
  if (minutes < 60) {
    return `${new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }).format(minutes)}m`;
  }
  const hours = minutes / 60;
  if (hours < 24) {
    return `${new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }).format(hours)}h`;
  }
  const days = hours / 24;
  return `${new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }).format(days)}d`;
}

function InkWellSystemTest() {
  const [state, setState] = createSignal<InkTestState>(loadInkTestState());
  const [resetOpen, setResetOpen] = createSignal(false);

  createEffect(
    () => state(),
    (value) => saveInkTestState(value),
  );

  const scenario = () => state().scenario;
  const period = () => state().billingPeriod;
  const periodDays = () => billingPeriodDays(period());
  const periodLabel = () => (period() === "weekly" ? "Weekly" : "Monthly");
  const periodDaysLabel = () => `${periodDays()}-day`;
  const tiers = () => state().tiers;
  const selected = () => state().selectedTier;
  const selectedValues = () =>
    tierValuesForPeriod(tiers()[selected()], period());
  const chatConfig = () => state().chat;
  const [chatState, setChatState] = createSignal<ChatSimState>(
    createChatSimState(
      tierValuesForPeriod(
        state().tiers[state().selectedTier],
        state().billingPeriod,
      ),
      state().scenario.startingBalancePct,
    ),
  );
  const [visibleChatCount, setVisibleChatCount] = createSignal(
    CHAT_RENDER_WINDOW,
  );
  const visibleChatMessages = createMemo(() => {
    const messages = chatState().messages;
    if (messages.length <= visibleChatCount()) return messages;
    return messages.slice(-visibleChatCount());
  });
  const hiddenChatCount = () =>
    Math.max(0, chatState().messages.length - visibleChatMessages().length);
  const chatWindowStart = () =>
    Math.max(0, chatState().messages.length - visibleChatMessages().length);
  let chatEnd: HTMLDivElement | undefined;
  const selectedMetrics = createMemo(() =>
    simulateInkTier(selectedValues(), scenario(), periodDays()),
  );

  createEffect(
    () => chatState().messages.length,
    (count) => {
      if (count === 0) return;
      window.requestAnimationFrame(() => {
        chatEnd?.scrollIntoView({ block: "end" });
      });
    },
  );

  const lastChatTurn = () => {
    const turns = chatState().turns;
    return turns.length > 0 ? turns[turns.length - 1] ?? null : null;
  };

  const activeContextTokens = createMemo(() => {
    const sim = chatState();
    const staticPrefix = Math.max(
      0,
      Math.round(chatConfig().staticPrefixTokens),
    );
    const summary = sim.prunedCount > 0 ? sim.summaryTokens : 0;
    let history = 0;
    for (let index = sim.prunedCount; index < sim.messages.length; index += 1) {
      history += sim.messages[index]?.tokens ?? 0;
    }
    return staticPrefix + summary + history;
  });

  const contextPercent = () => {
    const max = selectedValues().maxContext;
    if (max <= 0) return 0;
    return Math.min(100, (activeContextTokens() / max) * 100);
  };

  const recentChatTurns = createMemo(() => chatState().turns.slice(-20));
  const derivedRepliesPerDay = createMemo(() =>
    repliesPerDayForScenario(scenario()),
  );

  const comparison = createMemo(() =>
    INK_TIER_ORDER.map((id) => {
      const values = tierValuesForPeriod(tiers()[id], period());
      return {
        id,
        name: INK_TIERS[id].name,
        values,
        metrics: simulateInkTier(values, scenario(), periodDays()),
      };
    }),
  );

  const updateScenario = (patch: Partial<InkTestScenario>) => {
    setState((current) => ({
      ...current,
      scenario: { ...current.scenario, ...patch },
    }));
  };

  const selectPeriod = (next: BillingPeriod) => {
    if (period() === next) return;
    setState((current) => ({
      ...current,
      billingPeriod: next,
      scenario: { ...current.scenario, days: billingPeriodDays(next) },
    }));
    resetChat();
  };

  const updateChatConfig = (patch: Partial<InkTestState["chat"]>) => {
    setState((current) => ({
      ...current,
      chat: { ...current.chat, ...patch },
    }));
  };

  const resetChat = (values = selectedValues()) => {
    setVisibleChatCount(CHAT_RENDER_WINDOW);
    setChatState(
      createChatSimState(values, state().scenario.startingBalancePct),
    );
  };

  const selectedActiveHours = () => {
    const m = selectedMetrics();
    const days = Math.max(1, m.simulatedDays);
    return Math.min(24, m.hoursPerDay + m.waitedSeconds / 3600 / days);
  };

  const sendChatRequests = (count = 1) => {
    const config = state().chat;
    const tier = selectedValues();
    const currentScenario = state().scenario;
    setChatState((current) =>
      runChatSimRequests(current, count, config, tier, currentScenario),
    );
  };

  const updateTier = (id: InkTierId, patch: Partial<InkTestTierValues>) => {
    setState((current) => ({
      ...current,
      tiers: {
        ...current.tiers,
        [id]: { ...current.tiers[id], ...patch },
      },
    }));
  };

  const selectTier = (id: InkTierId) => {
    setState((current) => ({ ...current, selectedTier: id }));
    resetChat(tierValuesForPeriod(state().tiers[id], state().billingPeriod));
  };

  const resetSelectedTier = () => {
    const defaults = defaultTierValues();
    const tierId = selected();
    setState((current) => ({
      ...current,
      tiers: { ...current.tiers, [tierId]: defaults[tierId] },
    }));
    resetChat(tierValuesForPeriod(defaults[tierId], period()));
  };

  const selectedTierMeta = () => INK_TIERS[selected()];

  return (
    <div>
      <PageHeader
        title="Ink Well System Test"
        description="Tune each tier's well values and stress-test Ink expenses against a usage scenario."
      >
        <Button variant="outline" size="sm" onClick={() => setResetOpen(true)}>
          Reset defaults
        </Button>
      </PageHeader>

      <Show when={adminEmails().length === 0}>
        <p class="border-border bg-muted/40 text-muted-foreground mb-4 rounded-lg border px-3 py-2 text-xs">
          Internal page. Set{" "}
          <code class="text-foreground">VITE_ADMIN_EMAILS</code> to lock it to
          staff accounts.
        </p>
      </Show>

      <div class="space-y-6">
        <div class="space-y-3">
          <SectionLabel title="Tier to test">
            <div
              class="bg-muted inline-flex rounded-lg p-1"
              role="group"
              aria-label="Billing period"
            >
              <button
                type="button"
                aria-pressed={period() === "monthly" ? "true" : "false"}
                onClick={() => selectPeriod("monthly")}
                class={cn(
                  "rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                  period() === "monthly"
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                Monthly
              </button>
              <button
                type="button"
                aria-pressed={period() === "weekly" ? "true" : "false"}
                onClick={() => selectPeriod("weekly")}
                class={cn(
                  "rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                  period() === "weekly"
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                Weekly
              </button>
            </div>
          </SectionLabel>
          <p class="text-muted-foreground text-xs">
            {period() === "weekly"
              ? "Weekly plans keep the same refill rate and limits, with a scaled-down well and 7-day totals. Switching sets simulated days to 7."
              : "Monthly plans use the full well and 30-day totals. Switching sets simulated days to 30."}
          </p>
          <div class="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <For each={INK_TIER_ORDER}>
              {(id) => {
                const meta = INK_TIERS[id];
                const active = () => selected() === id;
                const values = () =>
                  tierValuesForPeriod(tiers()[id], period());
                return (
                  <button
                    type="button"
                    onClick={() => selectTier(id)}
                    aria-pressed={active() ? "true" : "false"}
                    class={cn(
                      "rounded-xl border px-3 py-2 text-left transition-colors",
                      active()
                        ? "border-primary bg-primary/5"
                        : "hover:bg-muted border-border",
                    )}
                  >
                    <div class="flex items-center justify-between gap-2">
                      <span class="font-medium">{meta.name}</span>
                      <Show when={active()}>
                        <Badge variant="default">Testing</Badge>
                      </Show>
                    </div>
                    <p class="text-muted-foreground mt-1 text-xs tabular-nums">
                      {formatUsd(values().priceUsd)}/
                      {period() === "weekly" && id !== "free" ? "wk" : "mo"}{" "}
                      · {formatDrops(values().capacity, 0)} drops
                    </p>
                    <p class="text-muted-foreground text-xs tabular-nums">
                      {formatDrops(values().regenPerMinute, 2)}/min ·{" "}
                      {formatInt(values().maxContext)} ctx ·{" "}
                      {formatInt(values().maxTokens)} out
                    </p>
                  </button>
                );
              }}
            </For>
          </div>
          <p class="text-muted-foreground text-xs">
            Ink rates: {RATE_CACHE_HIT_INPUT_1M} / {RATE_CACHE_MISS_INPUT_1M} /
            {RATE_OUTPUT_1M} drops per 1M hit / miss / output tokens · 10,000
            drops = $1.00.
          </p>
        </div>

        <div class="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <div class="flex items-start justify-between gap-3">
                <div>
                  <CardTitle>{selectedTierMeta().name} tier values</CardTitle>
                  <CardDescription>
                    Edit the well capacity, refill rate, and limits being tested.
                  </CardDescription>
                </div>
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={resetSelectedTier}
                >
                  Reset tier
                </Button>
              </div>
            </CardHeader>
            <CardContent class="grid gap-4 sm:grid-cols-2">
              <NumberField
                id="tier-capacity"
                label={`Well capacity (drops${period() === "weekly" ? " · weekly" : ""})`}
                value={selectedValues().capacity}
                step={100}
                onChange={(value) =>
                  updateTier(
                    selected(),
                    period() === "weekly"
                      ? { weeklyCapacity: Math.max(0, value) }
                      : { capacity: Math.max(0, value) },
                  )
                }
              />
              <NumberField
                id="tier-regen"
                label="Regen (drops / minute)"
                value={selectedValues().regenPerMinute}
                step={0.01}
                onChange={(value) =>
                  updateTier(selected(), {
                    regenPerMinute: Math.max(0, value),
                  })
                }
              />
              <NumberField
                id="tier-price"
                label={`Price (USD / ${period() === "weekly" ? "week" : "month"})`}
                value={selectedValues().priceUsd}
                step={0.01}
                onChange={(value) =>
                  updateTier(
                    selected(),
                    period() === "weekly"
                      ? { weeklyPriceUsd: Math.max(0, value) }
                      : { priceUsd: Math.max(0, value) },
                  )
                }
              />
              <NumberField
                id="tier-max-context"
                label="Max context (tokens)"
                value={selectedValues().maxContext}
                step={1000}
                onChange={(value) =>
                  updateTier(selected(), {
                    maxContext: Math.max(0, Math.round(value)),
                  })
                }
              />
              <NumberField
                id="tier-max-tokens"
                label="Max reply tokens"
                value={selectedValues().maxTokens}
                step={10}
                onChange={(value) =>
                  updateTier(selected(), {
                    maxTokens: Math.max(0, Math.round(value)),
                  })
                }
              />
              <div class="space-y-1.5 sm:col-span-2">
                <span class="text-sm font-medium">On prune</span>
                <div class="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant={
                      !selectedValues().skipSummary ? "default" : "outline"
                    }
                    aria-pressed={
                      !selectedValues().skipSummary ? "true" : "false"
                    }
                    onClick={() =>
                      updateTier(selected(), { skipSummary: false })
                    }
                  >
                    AI rolling summary
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={
                      selectedValues().skipSummary ? "default" : "outline"
                    }
                    aria-pressed={
                      selectedValues().skipSummary ? "true" : "false"
                    }
                    onClick={() =>
                      updateTier(selected(), { skipSummary: true })
                    }
                  >
                    Drop old turns (free)
                  </Button>
                </div>
                <p class="text-muted-foreground text-xs">
                  Skipping the summary LLM call on prune removes summary Ink
                  cost but loses memory continuity for dropped turns.
                </p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Usage scenario</CardTitle>
              <CardDescription>
                Shared across every tier in the comparison below.{" "}
                {formatDrops(scenario().hoursPerDay, 2)}h/day ×{" "}
                {formatInt(derivedRepliesPerDay())} replies/day.
              </CardDescription>
            </CardHeader>
            <CardContent class="grid gap-4 sm:grid-cols-2">
              <NumberField
                id="scenario-input-tokens"
                label="Input tokens / reply"
                value={scenario().inputTokensPerReply}
                step={500}
                onChange={(value) =>
                  updateScenario({
                    inputTokensPerReply: Math.max(0, Math.round(value)),
                  })
                }
              />
              <NumberField
                id="scenario-output-tokens"
                label="Output tokens / reply"
                value={scenario().outputTokensPerReply}
                step={50}
                onChange={(value) =>
                  updateScenario({
                    outputTokensPerReply: Math.max(0, Math.round(value)),
                  })
                }
              />
              <NumberField
                id="scenario-cache-hit"
                label="Cache hit rate (%)"
                value={scenario().cacheHitRatePct}
                min={0}
                max={100}
                onChange={(value) =>
                  updateScenario({
                    cacheHitRatePct: Math.min(100, Math.max(0, value)),
                  })
                }
              />
              <NumberField
                id="scenario-extra"
                label="Extra AI usage (%)"
                value={scenario().extraUsagePct}
                min={0}
                max={1000}
                hint="Summaries, translations, impersonation, retries."
                onChange={(value) =>
                  updateScenario({
                    extraUsagePct: Math.min(1000, Math.max(0, value)),
                  })
                }
              />
              <NumberField
                id="scenario-hours-day"
                label="Hours used / day"
                value={scenario().hoursPerDay}
                step={0.5}
                min={0}
                max={24}
                hint={`${formatInt(derivedRepliesPerDay())} replies/day at ${formatDrops(scenario().secondsBetweenRequests, 0)}s spacing.`}
                onChange={(value) =>
                  updateScenario({
                    hoursPerDay: Math.min(24, Math.max(0, value)),
                  })
                }
              />
              <NumberField
                id="scenario-seconds-between"
                label="Seconds between requests"
                value={scenario().secondsBetweenRequests}
                step={10}
                min={30}
                max={3600}
                hint="Hard rate limit: 2/min = 30s minimum. Waiting lets the well refill."
                onChange={(value) =>
                  updateScenario({
                    secondsBetweenRequests: Math.min(
                      3600,
                      Math.max(30, Math.round(value)),
                    ),
                  })
                }
              />
              <div class="space-y-1.5 sm:col-span-2">
                <span class="text-sm font-medium">When Ink runs low</span>
                <div class="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant={
                      scenario().autoWaitForInk ? "default" : "outline"
                    }
                    aria-pressed={scenario().autoWaitForInk ? "true" : "false"}
                    onClick={() =>
                      updateScenario({ autoWaitForInk: true })
                    }
                  >
                    Wait for refill
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={
                      !scenario().autoWaitForInk ? "default" : "outline"
                    }
                    aria-pressed={
                      !scenario().autoWaitForInk ? "true" : "false"
                    }
                    onClick={() =>
                      updateScenario({ autoWaitForInk: false })
                    }
                  >
                    Block request
                  </Button>
                </div>
                <p class="text-muted-foreground text-xs">
                  Waiting simulates the lazy well refilling and reports how
                  long the user waited.
                </p>
              </div>
              <NumberField
                id="scenario-days"
                label="Simulate days"
                value={scenario().days}
                step={1}
                min={1}
                max={365}
                onChange={(value) =>
                  updateScenario({
                    days: Math.min(365, Math.max(1, Math.round(value))),
                  })
                }
              />
              <NumberField
                id="scenario-start-balance"
                label="Starting balance (%)"
                value={scenario().startingBalancePct}
                min={0}
                max={100}
                onChange={(value) =>
                  updateScenario({
                    startingBalancePct: Math.min(100, Math.max(0, value)),
                  })
                }
              />
            </CardContent>
          </Card>
        </div>

        <div class="space-y-3">
          <SectionLabel title="Chat simulator">
            <Button
              variant="outline"
              size="sm"
              onClick={() => sendChatRequests(1)}
            >
              Send request
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => sendChatRequests(10)}
            >
              Send 10
            </Button>
            <Button variant="ghost" size="sm" onClick={() => resetChat()}>
              Reset chat
            </Button>
          </SectionLabel>

          <div class="grid gap-4 xl:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
            <Card>
              <CardHeader>
                <CardTitle>Chat settings</CardTitle>
                <CardDescription>
                  Each request appends a user message and reply through the same
                  sawtooth context, prefix cache, and Ink rules as sessions.
                </CardDescription>
              </CardHeader>
              <CardContent class="grid gap-4 sm:grid-cols-2 xl:grid-cols-1">
                <NumberField
                  id="chat-user-tokens"
                  label="User message length (tokens)"
                  value={chatConfig().userTokens}
                  step={10}
                  min={1}
                  onChange={(value) =>
                    updateChatConfig({
                      userTokens: Math.max(1, Math.round(value)),
                    })
                  }
                />
                <NumberField
                  id="chat-response-tokens"
                  label="Response length (tokens)"
                  value={chatConfig().responseTokens}
                  step={10}
                  min={1}
                  hint={`Capped by ${selectedTierMeta().name} max reply (${formatInt(selectedValues().maxTokens)} tokens).`}
                  onChange={(value) =>
                    updateChatConfig({
                      responseTokens: Math.max(1, Math.round(value)),
                    })
                  }
                />
                <NumberField
                  id="chat-static-prefix"
                  label="Static prefix (tokens)"
                  value={chatConfig().staticPrefixTokens}
                  step={100}
                  min={0}
                  hint="System prompt + character card + world state."
                  onChange={(value) =>
                    updateChatConfig({
                      staticPrefixTokens: Math.max(0, Math.round(value)),
                    })
                  }
                />
                <NumberField
                  id="chat-summary-tokens"
                  label="Rolling summary (tokens)"
                  value={chatConfig().summaryTokens}
                  step={50}
                  min={0}
                  hint={
                    selectedValues().skipSummary
                      ? "Disabled while this tier drops old turns without a summary."
                      : "Size of the summary block after a prune."
                  }
                  onChange={(value) =>
                    updateChatConfig({
                      summaryTokens: Math.max(0, Math.round(value)),
                    })
                  }
                />
                <NumberField
                  id="chat-seconds-between"
                  label="Seconds between requests"
                  value={scenario().secondsBetweenRequests}
                  step={10}
                  min={30}
                  max={3600}
                  hint={`Rate limit min 30s · ${formatInt(derivedRepliesPerDay())} replies/day over ${formatDrops(scenario().hoursPerDay, 2)} active hours.`}
                  onChange={(value) =>
                    updateScenario({
                      secondsBetweenRequests: Math.min(
                        3600,
                        Math.max(30, Math.round(value)),
                      ),
                    })
                  }
                />
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Simulated session</CardTitle>
                <CardDescription>
                  {chatState().messages.length} message
                  {chatState().messages.length === 1 ? "" : "s"} · turn{" "}
                  {chatState().turn} · {selectedTierMeta().name} tier
                </CardDescription>
              </CardHeader>
              <CardContent class="space-y-3">
                <div class="space-y-1">
                  <div class="flex items-center justify-between gap-2 text-xs">
                    <span class="text-muted-foreground">
                      Prompt context (static + summary + active history)
                    </span>
                    <span class="tabular-nums">
                      {formatInt(activeContextTokens())} /{" "}
                      {formatInt(selectedValues().maxContext)} tokens
                    </span>
                  </div>
                  <div class="bg-muted h-1.5 overflow-hidden rounded-full">
                    <div
                      class={cn(
                        "h-full rounded-full transition-[width]",
                        activeContextTokens() > selectedValues().maxContext
                          ? "bg-destructive"
                          : "bg-primary",
                      )}
                      style={{ width: `${contextPercent()}%` }}
                    />
                  </div>
                </div>

                <div class="grid grid-cols-2 gap-2 text-xs sm:grid-cols-3 xl:grid-cols-5">
                  <div class="bg-muted/40 rounded-lg border px-2 py-1.5">
                    <p class="text-muted-foreground">Well balance</p>
                    <p class="font-medium tabular-nums">
                      {formatDrops(chatState().balance, 1)} /{" "}
                      {formatDrops(selectedValues().capacity, 0)}
                    </p>
                  </div>
                  <div class="bg-muted/40 rounded-lg border px-2 py-1.5">
                    <p class="text-muted-foreground">Ink spent</p>
                    <p class="font-medium tabular-nums">
                      {formatDrops(chatState().totalInkSpent, 2)} drops
                    </p>
                  </div>
                  <div class="bg-muted/40 rounded-lg border px-2 py-1.5">
                    <p class="text-muted-foreground">Summary Ink</p>
                    <p class="font-medium tabular-nums">
                      {formatDrops(chatState().totalSummaryInk, 2)} drops
                    </p>
                  </div>
                  <div class="bg-muted/40 rounded-lg border px-2 py-1.5">
                    <p class="text-muted-foreground">Kept from cap</p>
                    <p class="font-medium tabular-nums">
                      {formatDrops(chatState().totalOverflow, 2)} drops
                    </p>
                    <p class="text-muted-foreground text-[10px] tabular-nums">
                      {formatDurationMs(
                        chatState().totalOverflowSeconds * 1000,
                      )}{" "}
                      full
                    </p>
                  </div>
                  <div class="bg-muted/40 rounded-lg border px-2 py-1.5">
                    <p class="text-muted-foreground">Simulated time</p>
                    <p class="font-medium tabular-nums">
                      {formatDurationMs(chatState().simulatedMs)}
                    </p>
                  </div>
                  <div class="bg-muted/40 rounded-lg border px-2 py-1.5">
                    <p class="text-muted-foreground">Waited for Ink</p>
                    <p class="font-medium tabular-nums">
                      {formatDurationMs(
                        chatState().totalWaitedSeconds * 1000,
                      )}
                    </p>
                  </div>
                  <div class="bg-muted/40 rounded-lg border px-2 py-1.5">
                    <p class="text-muted-foreground">Charged / sim hour</p>
                    <p class="font-medium tabular-nums">
                      {chatState().simulatedMs > 0
                        ? `${formatDrops(
                            chatState().totalInkSpent /
                              (chatState().simulatedMs / 3_600_000),
                            2,
                          )} drops`
                        : "—"}
                    </p>
                  </div>
                  <div class="bg-muted/40 rounded-lg border px-2 py-1.5">
                    <p class="text-muted-foreground">Last cache hit</p>
                    <p class="font-medium tabular-nums">
                      {lastChatTurn()
                        ? formatPct(lastChatTurn()?.cacheHitPct ?? 0)
                        : "—"}
                    </p>
                  </div>
                </div>

                <Show when={lastChatTurn()?.blocked}>
                  <p class="border-destructive/30 bg-destructive/10 text-destructive rounded-lg border px-3 py-2 text-xs">
                    Request blocked: insufficient Ink. Refill in about{" "}
                    {formatWaitSeconds(lastChatTurn()?.blockedUntilSeconds)}.
                  </p>
                </Show>

                <Show when={(lastChatTurn()?.waitedSeconds ?? 0) > 0}>
                  <p class="border-border bg-muted/40 text-muted-foreground rounded-lg border px-3 py-2 text-xs">
                    Waited {formatWaitSeconds(lastChatTurn()?.waitedSeconds)} for
                    the Ink Well to refill before this request.
                  </p>
                </Show>

                <div class="border-border bg-muted/20 flex max-h-96 min-h-48 flex-col gap-3 overflow-y-auto rounded-xl border p-3">
                  <Show
                    when={chatState().messages.length > 0}
                    fallback={
                      <p class="text-muted-foreground grid flex-1 place-items-center text-center text-sm">
                        Send a request to start filling the simulated chat.
                      </p>
                    }
                  >
                    <Show when={hiddenChatCount() > 0}>
                      <div class="flex justify-center">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            setVisibleChatCount(
                              (count) => count + CHAT_RENDER_WINDOW,
                            )
                          }
                        >
                          Show {Math.min(hiddenChatCount(), CHAT_RENDER_WINDOW)}{" "}
                          earlier message
                          {Math.min(hiddenChatCount(), CHAT_RENDER_WINDOW) === 1
                            ? ""
                            : "s"}
                        </Button>
                      </div>
                    </Show>
                    <For each={visibleChatMessages()}>
                      {(message, index) => {
                        const absoluteIndex = () =>
                          chatWindowStart() + index();
                        const pruned = () =>
                          absoluteIndex() < chatState().prunedCount;
                        const isUser = message.role === "user";
                        return (
                          <>
                            <div
                              class={cn(
                                "flex gap-2 [content-visibility:auto] [contain-intrinsic-size:auto_4rem]",
                                isUser && "flex-row-reverse",
                              )}
                            >
                              <div
                                class={cn(
                                  "grid size-7 shrink-0 place-items-center rounded-full text-[10px] font-semibold",
                                  isUser
                                    ? "bg-primary text-primary-foreground"
                                    : "bg-secondary text-secondary-foreground",
                                )}
                              >
                                {isUser ? "You" : "AI"}
                              </div>
                              <div
                                class={cn(
                                  "border-border bg-card max-w-[85%] rounded-xl border px-3 py-2 text-sm",
                                  isUser && "border-primary/20 bg-primary/10",
                                  pruned() && "opacity-50",
                                )}
                              >
                                <div class="mb-1 flex flex-wrap items-center gap-1.5">
                                  <span class="text-xs font-medium">
                                    {isUser
                                      ? "You"
                                      : `${selectedTierMeta().name} bot`}
                                  </span>
                                  <span
                                    class={cn(
                                      "rounded-full border px-1.5 py-0.5 text-[10px] tabular-nums",
                                      pruned()
                                        ? "bg-secondary text-secondary-foreground border-transparent"
                                        : "border-border",
                                    )}
                                  >
                                    {formatInt(message.tokens)} tokens
                                  </span>
                                  <Show when={pruned()}>
                                    <span class="bg-secondary text-secondary-foreground rounded-full px-1.5 py-0.5 text-[10px]">
                                      {chatState().summaryTokens > 0
                                        ? "in summary"
                                        : "dropped"}
                                    </span>
                                  </Show>
                                </div>
                                <p class="text-muted-foreground leading-snug">
                                  {chatPreview(
                                    message.role,
                                    message.tokens,
                                    absoluteIndex(),
                                  )}
                                </p>
                              </div>
                            </div>
                            <Show
                              when={
                                chatState().prunedCount > 0 &&
                                absoluteIndex() === chatState().prunedCount - 1
                              }
                            >
                              <div class="text-muted-foreground flex items-center gap-2 text-[11px]">
                                <span class="bg-border h-px flex-1" />
                                <span>
                                  {chatState().summaryTokens > 0
                                    ? `Rolling summary · ${formatInt(chatState().summaryTokens)} tokens · earlier turns folded out of context`
                                    : "Earlier turns dropped from context (summary skipped)"}
                                </span>
                                <span class="bg-border h-px flex-1" />
                              </div>
                            </Show>
                          </>
                        );
                      }}
                    </For>
                  </Show>
                  <div ref={chatEnd} />
                </div>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Request log</CardTitle>
              <CardDescription>
                Last 20 simulated requests with exact cache and Ink accounting.
              </CardDescription>
            </CardHeader>
            <CardContent class="p-0">
              <Show
                when={recentChatTurns().length > 0}
                fallback={
                  <p class="text-muted-foreground px-4 py-6 text-center text-sm">
                    No requests sent yet.
                  </p>
                }
              >
                <div class="overflow-x-auto">
                  <table class="w-full min-w-[48rem] text-sm">
                    <thead class="bg-muted/50 text-muted-foreground text-xs uppercase">
                      <tr>
                        <th class="px-3 py-2 text-left font-medium">Turn</th>
                        <th class="px-3 py-2 text-right font-medium">User</th>
                        <th class="px-3 py-2 text-right font-medium">Reply</th>
                        <th class="px-3 py-2 text-right font-medium">Prompt</th>
                        <th class="px-3 py-2 text-right font-medium">Cache hit</th>
                        <th class="px-3 py-2 text-right font-medium">Cost</th>
                        <th class="px-3 py-2 text-right font-medium">Well after</th>
                        <th class="px-3 py-2 text-left font-medium">Notes</th>
                      </tr>
                    </thead>
                    <tbody class="divide-y">
                      <For each={recentChatTurns()}>
                        {(turn) => (
                          <tr
                            class={cn(
                              turn.blocked && "bg-destructive/5",
                              "hover:bg-muted/30",
                            )}
                          >
                            <td class="px-3 py-2 tabular-nums">
                              {turn.turn}
                            </td>
                            <td class="px-3 py-2 text-right tabular-nums">
                              {formatInt(turn.userTokens)}
                            </td>
                            <td class="px-3 py-2 text-right tabular-nums">
                              {turn.blocked
                                ? "—"
                                : formatInt(turn.assistantTokens)}
                            </td>
                            <td class="px-3 py-2 text-right tabular-nums">
                              {formatInt(turn.promptTokens)}
                            </td>
                            <td class="px-3 py-2 text-right tabular-nums">
                              {turn.blocked ? "—" : formatPct(turn.cacheHitPct)}
                            </td>
                            <td class="px-3 py-2 text-right tabular-nums">
                              {turn.blocked
                                ? "—"
                                : `${formatDrops(turn.totalCost, 4)} drops`}
                            </td>
                            <td class="px-3 py-2 text-right tabular-nums">
                              {formatDrops(turn.balanceAfter, 1)}
                            </td>
                            <td class="text-muted-foreground px-3 py-2 text-xs">
                              {turn.blocked
                                ? `Blocked · refill ~${formatWaitSeconds(turn.blockedUntilSeconds)}`
                                : [
                                    turn.prunedMessages > 0
                                      ? `Pruned ${turn.prunedMessages} msg${turn.prunedMessages === 1 ? "" : "s"}`
                                      : null,
                                    turn.summarySkipped ? "summary skipped" : null,
                                    turn.summaryCost > 0
                                      ? `summary ${formatDrops(turn.summaryCost, 3)}`
                                      : null,
                                    turn.waitedSeconds > 0
                                      ? `waited ${formatWaitSeconds(turn.waitedSeconds)}`
                                      : null,
                                    turn.overflowDrops > 0
                                      ? `kept ${formatDrops(turn.overflowDrops, 2)}`
                                      : null,
                                    turn.replyCapped ? "reply capped" : null,
                                    `hit ${formatInt(turn.cacheHitTokens)} / miss ${formatInt(turn.cacheMissTokens)}`,
                                  ]
                                    .filter(Boolean)
                                    .join(" · ")}
                            </td>
                          </tr>
                        )}
                      </For>
                    </tbody>
                  </table>
                </div>
              </Show>
            </CardContent>
          </Card>
        </div>

        <div class="space-y-3">
          <SectionLabel title={`${selectedTierMeta().name} test results`} />
          <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Cost / reply"
              value={`${formatDrops(selectedMetrics().costPerReply, 4)} drops`}
              detail={formatPreciseUsd(selectedMetrics().costPerReplyUsd)}
            />
            <StatCard
              label={`${periodDaysLabel()} Ink spend`}
              value={`${formatDrops(selectedMetrics().monthlyDrops, 0)} drops`}
              detail={`${formatUsd(selectedMetrics().monthlyApiCostUsd, 2)} API cost${
                selectedMetrics().unthrottledMonthlyDrops >
                selectedMetrics().reachableMonthlyDrops
                  ? " · capped by well"
                  : ""
              }`}
            />
            <StatCard
              label={`${periodLabel()} profit`}
              value={formatUsd(selectedMetrics().monthlyProfit)}
              detail={
                selectedMetrics().marginPct === null
                  ? "Free tier"
                  : `${formatPct(selectedMetrics().marginPct)} margin on ${formatUsd(selectedValues().priceUsd)}`
              }
            />
            <StatCard
              label="Sustainable replies / day"
              value={
                selectedMetrics().sustainableRepliesPerDay === null
                  ? "—"
                  : formatInt(selectedMetrics().sustainableRepliesPerDay ?? 0)
              }
              detail={`Well refills ${formatDrops(selectedMetrics().monthlyRegenerated, 0)} drops / ${periodDays()}d`}
            />
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Simulation detail</CardTitle>
              <CardDescription>
                Lazy well refill over {selectedMetrics().simulatedDays} day
                {selectedMetrics().simulatedDays === 1 ? "" : "s"} at{" "}
                {formatDrops(selectedMetrics().hoursPerDay, 2)}h/day ·{" "}
                {formatInt(selectedMetrics().repliesPerDay)} replies/day ·{" "}
                {formatDrops(selectedMetrics().secondsBetweenRequests, 0)}s
                spacing.
              </CardDescription>
            </CardHeader>
            <CardContent class="space-y-4">
              <Show
                when={
                  selectedMetrics().usage.contextCapped ||
                  selectedMetrics().usage.replyCapped
                }
              >
                <div class="flex flex-wrap gap-2">
                  <Show when={selectedMetrics().usage.contextCapped}>
                    <Badge variant="destructive">
                      Input capped at {formatInt(selectedValues().maxContext)}{" "}
                      context tokens
                    </Badge>
                  </Show>
                  <Show when={selectedMetrics().usage.replyCapped}>
                    <Badge variant="destructive">
                      Output capped at {formatInt(selectedValues().maxTokens)}{" "}
                      reply tokens
                    </Badge>
                  </Show>
                </div>
              </Show>

              <dl class="bg-muted/40 grid gap-2 rounded-lg border p-3 text-sm sm:grid-cols-2">
                <MetricRow
                  label="Billed prompt hit / miss"
                  value={`${formatDrops(selectedMetrics().usage.promptCacheHitTokens, 0)} / ${formatDrops(selectedMetrics().usage.promptCacheMissTokens, 0)} tokens`}
                />
                <MetricRow
                  label="Billed output tokens"
                  value={`${formatDrops(selectedMetrics().usage.completionTokens, 0)} tokens`}
                />
                <MetricRow
                  label="Replies completed"
                  value={`${formatInt(selectedMetrics().simulatedReplies)} · ${formatDrops(
                    selectedMetrics().simulatedReplies /
                      Math.max(1, selectedMetrics().simulatedDays),
                    1,
                  )}/day avg`}
                />
                <MetricRow
                  label="Waited for Ink"
                  value={formatDurationMs(
                    selectedMetrics().waitedSeconds * 1000,
                  )}
                />
                <MetricRow
                  label="Forced refill waits"
                  value={formatInt(selectedMetrics().forcedWaits)}
                />
                <MetricRow
                  label="Effective hours / day"
                  value={`${formatDrops(selectedActiveHours(), 2)}h incl. waits`}
                />
                <MetricRow
                  label="Charged / active hour"
                  value={`${formatDrops(
                    selectedMetrics().monthlyDrops /
                      Math.max(
                        1e-9,
                        selectedMetrics().simulatedDays * selectedActiveHours(),
                      ),
                    1,
                  )} drops`}
                />
                <MetricRow
                  label={`${periodDaysLabel()} well supply`}
                  value={`${formatDrops(selectedMetrics().reachableMonthlyDrops, 0)} drops`}
                />
                <MetricRow
                  label={`Unthrottled ${periodDaysLabel()} demand`}
                  value={`${formatDrops(selectedMetrics().unthrottledMonthlyDrops, 0)} drops`}
                />
                <MetricRow
                  label={`Actual ${periodDaysLabel()} spend`}
                  value={`${formatDrops(selectedMetrics().monthlyDrops, 0)} drops`}
                />
                <MetricRow
                  label={`Actual ${periodDaysLabel()} refill`}
                  value={`${formatDrops(selectedMetrics().simulatedRegenerated, 0)} drops`}
                />
                <MetricRow
                  label="Kept from full well"
                  value={`${formatDrops(selectedMetrics().overflowDrops, 1)} drops over ${selectedMetrics().simulatedDays}d`}
                />
                <MetricRow
                  label="Kept / period (cap overflow)"
                  value={`${formatDrops(selectedMetrics().overflowPerMonth, 0)} drops · ${formatUsd(selectedMetrics().keptValueUsd)}`}
                />
                <MetricRow
                  label="Full-well time"
                  value={formatDurationMs(selectedMetrics().overflowSeconds * 1000)}
                />
                <MetricRow
                  label="Final well balance"
                  value={`${formatDrops(selectedMetrics().finalBalance, 1)} / ${formatDrops(selectedValues().capacity, 0)} drops`}
                />
                <MetricRow
                  label="Lowest well balance"
                  value={`${formatDrops(selectedMetrics().minBalance, 1)} drops`}
                />
                <MetricRow
                  label="Blocked replies"
                  value={formatInt(selectedMetrics().blockedReplies)}
                  class={
                    selectedMetrics().blockedReplies > 0
                      ? "text-destructive"
                      : undefined
                  }
                />
                <MetricRow
                  label="First wait / block"
                  value={
                    selectedMetrics().firstBlockedAtDay === null
                      ? "Never"
                      : `Day ${Math.ceil(selectedMetrics().firstBlockedAtDay ?? 0)}`
                  }
                />
                <MetricRow
                  label="Break-even replies / period"
                  value={
                    selectedMetrics().breakEvenRepliesPerMonth === null
                      ? "—"
                      : formatInt(
                          selectedMetrics().breakEvenRepliesPerMonth ?? 0,
                        )
                  }
                />
                <MetricRow
                  label={`Revenue / ${period() === "weekly" ? "week" : "month"}`}
                  value={formatUsd(selectedMetrics().monthlyRevenue)}
                />
              </dl>

              <div class="space-y-1">
                <div class="flex items-center justify-between text-xs">
                  <span class="text-muted-foreground">
                    Final well ({selectedTierMeta().name})
                  </span>
                  <span class="tabular-nums">
                    {formatDrops(selectedMetrics().finalBalance, 0)} /{" "}
                    {formatDrops(selectedValues().capacity, 0)}
                  </span>
                </div>
                <div class="bg-muted h-2 overflow-hidden rounded-full">
                  <div
                    class={cn(
                      "h-full rounded-full transition-[width]",
                      selectedMetrics().blockedReplies > 0
                        ? "bg-destructive"
                        : "bg-primary",
                    )}
                    style={{
                      width: `${
                        selectedValues().capacity > 0
                          ? Math.min(
                              100,
                              (selectedMetrics().finalBalance /
                                selectedValues().capacity) *
                                100,
                            )
                          : 0
                      }%`,
                    }}
                  />
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        <div class="space-y-3">
          <SectionLabel title="All tiers comparison" />
          <Card>
            <CardContent class="p-0">
              <p class="text-muted-foreground border-b px-3 py-2 text-xs">
                Cost and profit are capped at each tier's reachable{" "}
                {periodDays()}-day supply (starting balance + {periodDays()} days
                of regen), so a slower well cannot be billed beyond what it can
                actually spend. The Waited column shows the resulting throttle.
              </p>
              <div class="overflow-x-auto">
                <table class="w-full min-w-[58rem] text-sm">
                  <thead class="bg-muted/50 text-muted-foreground text-xs uppercase">
                    <tr>
                      <th class="px-3 py-2 text-left font-medium">Tier</th>
                      <th class="px-3 py-2 text-right font-medium">Price</th>
                      <th class="px-3 py-2 text-right font-medium">Capacity</th>
                      <th class="px-3 py-2 text-right font-medium">Regen / min</th>
                      <th class="px-3 py-2 text-right font-medium">Drops / reply</th>
                      <th class="px-3 py-2 text-right font-medium">
                        {periodDays()}d API cost
                      </th>
                      <th class="px-3 py-2 text-right font-medium">
                        {periodDays()}d profit
                      </th>
                      <th class="px-3 py-2 text-right font-medium">Margin</th>
                      <th class="px-3 py-2 text-right font-medium">
                        Waited ({periodDays()}d)
                      </th>
                      <th class="px-3 py-2 text-right font-medium">
                        Kept / mo
                      </th>
                      <th class="px-3 py-2 text-right font-medium">
                        Sustainable / day
                      </th>
                      <th class="px-3 py-2 text-right font-medium">Final well</th>
                      <th class="px-3 py-2 text-right font-medium">Blocked</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y">
                    <For each={comparison()}>
                      {(row) => (
                        <tr
                          class={cn(
                            row.id === selected() && "bg-primary/5",
                            "hover:bg-muted/30",
                          )}
                        >
                          <td class="px-3 py-2 font-medium">
                            <button
                              type="button"
                              class="text-left hover:underline"
                              onClick={() => selectTier(row.id)}
                            >
                              {row.name}
                            </button>
                          </td>
                          <td class="px-3 py-2 text-right tabular-nums">
                            {formatUsd(row.values.priceUsd)}
                          </td>
                          <td class="px-3 py-2 text-right tabular-nums">
                            {formatDrops(row.values.capacity, 0)}
                          </td>
                          <td class="px-3 py-2 text-right tabular-nums">
                            {formatDrops(row.values.regenPerMinute, 2)}
                          </td>
                          <td class="px-3 py-2 text-right tabular-nums">
                            {formatDrops(row.metrics.costPerReply, 4)}
                          </td>
                          <td class="px-3 py-2 text-right tabular-nums">
                            {formatUsd(row.metrics.monthlyApiCostUsd, 2)}
                          </td>
                          <td
                            class={cn(
                              "px-3 py-2 text-right tabular-nums",
                              row.metrics.monthlyProfit < 0 &&
                                "text-destructive",
                            )}
                          >
                            {formatUsd(row.metrics.monthlyProfit, 2)}
                          </td>
                          <td class="px-3 py-2 text-right tabular-nums">
                            {formatPct(row.metrics.marginPct)}
                          </td>
                          <td class="px-3 py-2 text-right tabular-nums">
                            {formatDurationMs(
                              ((row.metrics.waitedSeconds * periodDays()) /
                                Math.max(1, row.metrics.simulatedDays)) *
                                1000,
                            )}
                          </td>
                          <td class="px-3 py-2 text-right tabular-nums">
                            {formatDrops(row.metrics.overflowPerMonth, 0)}
                          </td>
                          <td class="px-3 py-2 text-right tabular-nums">
                            {row.metrics.sustainableRepliesPerDay === null
                              ? "—"
                              : formatInt(
                                  row.metrics.sustainableRepliesPerDay ?? 0,
                                )}
                          </td>
                          <td class="px-3 py-2 text-right tabular-nums">
                            {formatDrops(row.metrics.finalBalance, 0)}
                          </td>
                          <td
                            class={cn(
                              "px-3 py-2 text-right tabular-nums",
                              row.metrics.blockedReplies > 0 &&
                                "text-destructive",
                            )}
                          >
                            {formatInt(row.metrics.blockedReplies)}
                          </td>
                        </tr>
                      )}
                    </For>
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      <ConfirmDialog
        open={resetOpen()}
        onOpenChange={setResetOpen}
        title="Reset Ink Well test?"
        description="This restores every tier's default values and the default usage scenario."
        confirmLabel="Reset"
        busyLabel="Resetting…"
        variant="default"
        onConfirm={() => {
          const defaults = createDefaultInkTestState();
          setState(defaults);
          resetChat(defaults.tiers[defaults.selectedTier]);
        }}
      />
    </div>
  );
}

/** Internal admin test page for the Ink Well economy. */
export function InkWellTestPage() {
  const auth = useAuth();
  const allowed = () => isAdminEmail(auth.user()?.email);

  return (
    <Show
      when={allowed()}
      fallback={
        <div class="mx-auto max-w-2xl">
          <PageHeader
            title="Ink Well System Test"
            description="Internal Ink economy simulator."
          />
          <Card>
            <CardContent class="flex flex-col items-center gap-2 py-12 text-center">
              <p class="font-medium">Admin access required</p>
              <p class="text-muted-foreground text-sm">
                This page exposes internal Ink rates and tier economics.
              </p>
            </CardContent>
          </Card>
        </div>
      }
    >
      {(_allowed) => <InkWellSystemTest />}
    </Show>
  );
}
