import {
  Show,
  createEffect,
  createMemo,
  createSignal,
  onCleanup,
  untrack,
} from "solid-js";

import {
  currentInkBalance,
  formatInkDrops,
  formatInkRate,
  getInkTierConfig,
} from "~/lib/ink";
import {
  inkNow,
  inkState,
  inkWave,
  retainInkPolling,
  startInkRefill,
} from "~/lib/ink-store";
import { cn } from "~/lib/utils";

/** Latest wave the sidebar has already animated (shared across mounts). */
let lastSidebarWaveId = 0;

function useLiveInk(replayOnMount = false) {
  onCleanup(retainInkPolling());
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

  // Waves are recorded in the shared store. The sidebar is unmounted during
  // full-screen sessions, so it replays any wave it missed while away. Reading
  // the current wave here is a deliberate one-shot snapshot, not a subscription.
  const initialWave = untrack(() => inkWave());
  const replayWave =
    replayOnMount && initialWave && initialWave.id > lastSidebarWaveId
      ? initialWave
      : null;
  let handledWave = initialWave?.id ?? 0;
  if (replayOnMount) {
    lastSidebarWaveId = Math.max(lastSidebarWaveId, initialWave?.id ?? 0);
  }
  // Seed the keys with a truthy value when replaying so the wave renders on
  // mount without writing to a signal during setup.
  const [refillKey, setRefillKey] = createSignal(
    replayWave?.kind === "refill" ? 1 : 0,
  );
  const [spendKey, setSpendKey] = createSignal(
    replayWave?.kind === "spend" ? 1 : 0,
  );
  const bumpRefill = () => setRefillKey((key) => key + 1);
  const bumpSpend = () => setSpendKey((key) => key + 1);
  createEffect(
    () => inkWave(),
    (wave) => {
      if (!wave || wave.id <= handledWave) return;
      handledWave = wave.id;
      if (replayOnMount) {
        lastSidebarWaveId = Math.max(lastSidebarWaveId, wave.id);
      }
      if (wave.kind === "refill") bumpRefill();
      else bumpSpend();
    },
  );

  // Regen is continuous, so pulse the fill sheen once a second while the well
  // can still fill (below capacity).
  if (typeof window !== "undefined") {
    const fillTimer = window.setInterval(() => {
      if (document.hidden) return;
      const value = untrack(() => inkState());
      if (!value || value.regenPerMinute <= 0) return;
      if (untrack(() => balance()) >= value.capacity) return;
      bumpRefill();
    }, 1000);
    onCleanup(() => window.clearInterval(fillTimer));
  }

  // While replaying, paint the bar at its pre-change width, then drop the seed
  // so the live percent takes over and the width transition eases to it.
  const [seedPercent, setSeedPercent] = createSignal<number | null>(
    replayWave ? replayWave.fromPercent : null,
  );
  const barPercent = () => seedPercent() ?? percent();
  if (replayWave) {
    const release = () => setSeedPercent(null);
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(() => requestAnimationFrame(release));
    } else {
      release();
    }
  }

  return { state, balance, percent, barPercent, refillKey, spendKey };
}

/** Compact Ink Well meter shown in the main navigation sidebar. */
export function InkWellSidebar() {
  const { state, balance, percent, barPercent, refillKey, spendKey } =
    useLiveInk(true);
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
            <div class="bg-muted relative h-2 overflow-hidden rounded-full">
              <div
                class="bg-primary relative h-full overflow-hidden rounded-full transition-[width] duration-500 ease-out"
                style={{ width: `${barPercent()}%` }}
              >
                <Show when={refillKey()} keyed>
                  <span class="ink-refill-wave" aria-hidden="true" />
                </Show>
                <Show when={spendKey()} keyed>
                  <span class="ink-spend-wave" aria-hidden="true" />
                </Show>
              </div>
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
  const { state, balance, barPercent, refillKey, spendKey } = useLiveInk();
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
              <div class="bg-muted relative h-2 min-w-20 flex-1 overflow-hidden rounded-full">
                <div
                  class="bg-primary relative h-full overflow-hidden rounded-full transition-[width] duration-500 ease-out"
                  style={{ width: `${barPercent()}%` }}
                >
                  <Show when={refillKey()} keyed>
                    <span class="ink-refill-wave" aria-hidden="true" />
                  </Show>
                  <Show when={spendKey()} keyed>
                    <span class="ink-spend-wave" aria-hidden="true" />
                  </Show>
                </div>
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
