import { Show, createEffect, createMemo, createSignal } from "solid-js";

import {
  currentInkBalance,
  formatInkDrops,
  formatInkRate,
  getInkTierConfig,
} from "~/lib/ink";
import { inkNow, inkState, startInkRefill } from "~/lib/ink-store";
import { cn } from "~/lib/utils";

function useLiveInk() {
  const state = () => inkState();
  const balance = createMemo(() => {
    const value = state();
    if (!value) return 0;
    return currentInkBalance(
      value.balance,
      value.capacity,
      value.regenPerMinute,
      value.lastUpdatedAt,
      inkNow(),
    );
  });
  const percent = createMemo(() => {
    const value = state();
    if (!value || value.capacity <= 0) return 0;
    return Math.min(100, Math.max(0, (balance() / value.capacity) * 100));
  });
  // Bump a key whenever the balance rises so the refill wave remounts and
  // replays its sweep. Initial load and spending decreases don't trigger it.
  const [waveKey, setWaveKey] = createSignal(0);
  let previous: number | null = null;
  createEffect(
    () => ({ hasInk: Boolean(state()), value: balance() }),
    ({ hasInk, value }) => {
      if (!hasInk) {
        previous = null;
        return;
      }
      if (previous !== null && value > previous + 0.01) {
        setWaveKey((key) => key + 1);
      }
      previous = value;
    },
  );
  return { state, balance, percent, waveKey };
}

/** Compact Ink Well meter shown in the main navigation sidebar. */
export function InkWellSidebar() {
  const { state, balance, percent, waveKey } = useLiveInk();
  const [refillBusy, setRefillBusy] = createSignal(false);
  const [refillError, setRefillError] = createSignal<string | null>(null);
  const isLow = createMemo(() => {
    const ink = state();
    return ink ? balance() < ink.capacity * 0.2 : false;
  });
  const refill = async () => {
    setRefillError(null);
    setRefillBusy(true);
    try {
      await startInkRefill("vial");
    } catch (cause) {
      setRefillError(
        cause instanceof Error ? cause.message : "Could not start the refill.",
      );
    } finally {
      setRefillBusy(false);
    }
  };
  return (
    <div class="bg-muted/40 space-y-1.5 rounded-lg border px-3 py-2">
      <div class="flex items-center justify-between gap-2 text-xs">
        <span class="font-medium">Ink Well</span>
        <Show when={state()}>
          {(ink) => (
            <span class="text-muted-foreground">
              {ink().tierName} · {formatInkRate(ink().regenPerMinute)}
            </span>
          )}
        </Show>
      </div>
      <Show
        when={state()}
        fallback={<p class="text-muted-foreground text-xs">Loading…</p>}
      >
        {(ink) => (
          <>
            <div class="flex items-baseline justify-between gap-2 text-xs tabular-nums">
              <span class="font-semibold">
                {formatInkDrops(balance())}
                <span class="text-muted-foreground font-normal">
                  {" "}
                  / {formatInkDrops(ink().capacity)} drops
                </span>
              </span>
              <span class="text-muted-foreground">{Math.round(percent())}%</span>
            </div>
            <div class="bg-muted relative h-1.5 overflow-hidden rounded-full">
              <div
                class="bg-primary h-full rounded-full transition-[width]"
                style={{ width: `${percent()}%` }}
              />
              <Show when={waveKey()} keyed>
                <span class="ink-refill-wave" aria-hidden="true" />
              </Show>
            </div>
            <Show when={isLow()}>
              <div class="flex items-center justify-between gap-2 pt-0.5">
                <span class="text-muted-foreground text-[11px]">
                  Running low
                </span>
                <button
                  type="button"
                  class="text-primary text-[11px] font-medium hover:underline disabled:opacity-50"
                  disabled={refillBusy()}
                  onClick={() => void refill()}
                >
                  {refillBusy() ? "Opening…" : "Refill Ink"}
                </button>
              </div>
            </Show>
            <Show when={refillError()}>
              {(message) => (
                <p class="text-destructive text-[11px]">{message()}</p>
              )}
            </Show>
          </>
        )}
      </Show>
    </div>
  );
}

/** Larger Ink Well readout for the chat screen header. */
export function InkWellPanel(props: { class?: string }) {
  const { state, balance, percent, waveKey } = useLiveInk();
  return (
    <div
      class={cn(
        "bg-muted/40 flex min-w-44 flex-col gap-1 rounded-lg border px-3 py-1.5",
        props.class,
      )}
    >
      <Show
        when={state()}
        fallback={
          <p class="text-muted-foreground text-xs">Ink Well loading…</p>
        }
      >
        {(ink) => (
          <>
            <div class="flex items-center justify-between gap-3 text-xs">
              <span class="font-medium">Ink Well</span>
              <span class="text-muted-foreground">
                {ink().tierName} · {formatInkRate(ink().regenPerMinute)}
              </span>
            </div>
            <div class="flex items-center gap-2">
              <div class="bg-muted relative h-1.5 min-w-20 flex-1 overflow-hidden rounded-full">
                <div
                  class="bg-primary h-full rounded-full transition-[width]"
                  style={{ width: `${percent()}%` }}
                />
                <Show when={waveKey()} keyed>
                  <span class="ink-refill-wave" aria-hidden="true" />
                </Show>
              </div>
              <span class="text-xs font-medium tabular-nums">
                {formatInkDrops(balance())} /{" "}
                {formatInkDrops(ink().capacity)}
              </span>
            </div>
          </>
        )}
      </Show>
    </div>
  );
}

/** Tier details shown where space allows (e.g. session sidebar). */
export function InkWellTierLine() {
  const tier = createMemo(() => {
    const value = inkState();
    return value ? getInkTierConfig(value.tier) : null;
  });
  return (
    <Show when={tier()}>
      {(config) => (
        <p class="text-muted-foreground text-xs">
          {config().name} tier · {config().maxContext.toLocaleString()} token
          context · {config().maxTokens} token replies
        </p>
      )}
    </Show>
  );
}
