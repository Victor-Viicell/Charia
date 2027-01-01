import { createSignal } from "solid-js";

import { ApiError } from "./content";

/**
 * Client-side mirror of the server's generation rate limit (2 replies per
 * minute). When a 429 arrives we remember when the window reopens so the
 * composer can show a countdown and disable generation until then.
 */
const STORAGE_KEY = "charia-generation-cooldown";

function readStoredDeadline(): number {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const value = raw ? Number(raw) : 0;
    return Number.isFinite(value) && value > Date.now() ? value : 0;
  } catch {
    return 0;
  }
}

function writeStoredDeadline(value: number): void {
  try {
    if (value > Date.now()) {
      window.localStorage.setItem(STORAGE_KEY, String(value));
    } else {
      window.localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // Best effort: storage can be unavailable in private browsing.
  }
}

const [cooldownUntil, setCooldownUntil] = createSignal(
  typeof window === "undefined" ? 0 : readStoredDeadline(),
);
const [cooldownNow, setCooldownNow] = createSignal(Date.now());
let timer: number | undefined;

function stopTimer(): void {
  if (timer === undefined) return;
  window.clearInterval(timer);
  timer = undefined;
}

function tick(): void {
  const now = Date.now();
  setCooldownNow(now);
  if (cooldownUntil() <= now) {
    stopTimer();
    setCooldownUntil(0);
    writeStoredDeadline(0);
  }
}

function startTimer(): void {
  if (typeof window === "undefined" || timer !== undefined) return;
  timer = window.setInterval(tick, 500);
}

if (typeof window !== "undefined" && cooldownUntil() > Date.now()) {
  startTimer();
}

/** Start (or extend) the cooldown for `seconds` from now. */
export function startGenerationCooldown(seconds: number): void {
  const safe = Math.max(1, Math.ceil(seconds));
  const deadline = Date.now() + safe * 1000;
  setCooldownNow(Date.now());
  setCooldownUntil((current) => {
    const next = Math.max(current, deadline);
    writeStoredDeadline(next);
    return next;
  });
  startTimer();
}

/** Seconds remaining on the generation cooldown (0 when ready). */
export function cooldownRemainingSeconds(): number {
  return Math.max(0, Math.ceil((cooldownUntil() - cooldownNow()) / 1000));
}

/** If `error` is the server's rate limit, start the cooldown and return true. */
export function applyGenerationCooldown(error: unknown): boolean {
  if (!(error instanceof ApiError)) return false;
  if (error.code !== "rate_limited" && error.status !== 429) return false;
  startGenerationCooldown(error.retryAfterSeconds ?? 60);
  return true;
}

/** Format remaining seconds as m:ss. */
export function formatCooldown(seconds: number): string {
  const safe = Math.max(0, Math.ceil(seconds));
  const minutes = Math.floor(safe / 60);
  const rest = safe % 60;
  return `${minutes}:${String(rest).padStart(2, "0")}`;
}
