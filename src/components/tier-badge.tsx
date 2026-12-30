import { Show, createUniqueId } from "solid-js";

import type { InkTierId } from "~/lib/ink";
import { cn } from "~/lib/utils";

const TIER_STYLES: Record<InkTierId, string> = {
  free: "text-zinc-400",
  starter: "text-purple-300",
  pro: "text-purple-400 drop-shadow-[0_0_8px_rgba(168,85,247,0.5)]",
  ultra: "text-amber-300 drop-shadow-[0_0_8px_rgba(245,158,11,0.35)]",
};

/** Metallic stop palettes shared with the tiered username text. */
const METALLIC_STOPS: Record<InkTierId, string[]> = {
  free: ["#5f6670", "#d7dce2", "#8b929c", "#f1f4f7", "#7a828d", "#c8ced6"],
  starter: ["#7c4a1e", "#e9b37a", "#a15c2a", "#ffe0b8", "#8a4d21", "#d99a61"],
  pro: ["#5b21b6", "#c4b5fd", "#7c3aed", "#ede9fe", "#6d28d9", "#b197fc"],
  ultra: ["#92400e", "#fcd34d", "#b45309", "#fff7cc", "#f59e0b", "#fde68a"],
};

function MetallicGradient(props: { id: string; tier: InkTierId }) {
  const stops = METALLIC_STOPS[props.tier];
  return (
    <defs>
      <linearGradient
        id={props.id}
        x1="3"
        y1="2"
        x2="21"
        y2="22"
        gradientUnits="userSpaceOnUse"
      >
        {stops.map((color, index) => (
          <stop
            offset={`${(index / (stops.length - 1)) * 100}%`}
            stop-color={color}
          />
        ))}
      </linearGradient>
    </defs>
  );
}

const SVG_PROPS = {
  xmlns: "http://www.w3.org/2000/svg",
  width: 24,
  height: 24,
  viewBox: "0 0 24 24",
  fill: "none",
  "aria-hidden": "true" as const,
};

function CrescentDropIcon() {
  const gradientId = `charia-free-${createUniqueId()}`;
  const stroke = `url(#${gradientId})`;
  return (
    <svg {...SVG_PROPS}>
      <MetallicGradient id={gradientId} tier="free" />
      <path
        d="M12 4.5C12 4.5 7.5 9.6 7.5 13C7.5 15.4853 9.51472 17.5 12 17.5C14.4853 17.5 16.5 15.4853 16.5 13C16.5 9.6 12 4.5 12 4.5Z"
        stroke={stroke}
        stroke-width="1.75"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
      <path
        d="M5.5 16.5C7.1 19.2 9.4 20.5 12 20.5C14.6 20.5 16.9 19.2 18.5 16.5"
        stroke={stroke}
        stroke-width="1.75"
        stroke-linecap="round"
      />
    </svg>
  );
}

function InkNibIcon() {
  const gradientId = `charia-starter-${createUniqueId()}`;
  const stroke = `url(#${gradientId})`;
  const fill = `url(#${gradientId})`;
  return (
    <svg {...SVG_PROPS}>
      <MetallicGradient id={gradientId} tier="starter" />
      <path
        d="M12 3L18.5 11.5L15.5 18.5H8.5L5.5 11.5L12 3Z"
        stroke={stroke}
        stroke-width="1.75"
        stroke-linejoin="round"
      />
      <path
        d="M12 3V11.5"
        stroke={stroke}
        stroke-width="1.75"
        stroke-linecap="round"
      />
      <circle cx="12" cy="13" r="1.6" fill={fill} />
      <path
        d="M8 21H16"
        stroke={stroke}
        stroke-width="1.75"
        stroke-linecap="round"
      />
    </svg>
  );
}

function DualCrescentStarIcon() {
  const gradientId = `charia-pro-${createUniqueId()}`;
  const stroke = `url(#${gradientId})`;
  const fill = `url(#${gradientId})`;
  return (
    <svg {...SVG_PROPS}>
      <MetallicGradient id={gradientId} tier="pro" />
      <path
        d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"
        stroke={stroke}
        stroke-width="1.75"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
      <path
        d="M16.5 5.2L17.7 7.3L19.8 8.5L17.7 9.7L16.5 11.8L15.3 9.7L13.2 8.5L15.3 7.3L16.5 5.2Z"
        fill={fill}
      />
    </svg>
  );
}

function CelestialInkSealIcon() {
  const gradientId = `charia-ultra-${createUniqueId()}`;
  const stroke = `url(#${gradientId})`;
  const fill = `url(#${gradientId})`;
  return (
    <svg {...SVG_PROPS}>
      <MetallicGradient id={gradientId} tier="ultra" />
      <path
        d="M12 2L14.2 8.2L20.4 6L16.8 11.5L22 15L15.6 15.8L16.5 22L12 17.4L7.5 22L8.4 15.8L2 15L7.2 11.5L3.6 6L9.8 8.2L12 2Z"
        stroke={stroke}
        stroke-width="1.65"
        stroke-linejoin="round"
      />
      <circle cx="12" cy="12.5" r="2.75" fill={fill} />
      <circle cx="12" cy="3.5" r="0.8" fill={fill} />
    </svg>
  );
}

export interface TierBadgeProps {
  tier: InkTierId;
  size?: "md" | "sm";
  class?: string;
}

/** Progressive celestial-ink badge for each subscription tier. */
export function TierBadge(props: TierBadgeProps) {
  return (
    <span
      class={cn(
        "grid shrink-0 place-items-center",
        props.size === "sm"
          ? "size-4 [&_svg]:size-4"
          : "size-10 rounded-xl border border-white/10 bg-white/5",
        TIER_STYLES[props.tier],
        props.class,
      )}
      title={`${props.tier} tier emblem`}
    >
      <Show when={props.tier === "free"}>
        <CrescentDropIcon />
      </Show>
      <Show when={props.tier === "starter"}>
        <InkNibIcon />
      </Show>
      <Show when={props.tier === "pro"}>
        <DualCrescentStarIcon />
      </Show>
      <Show when={props.tier === "ultra"}>
        <CelestialInkSealIcon />
      </Show>
    </span>
  );
}
