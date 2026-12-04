import type { BarTone } from "@/lib/data/reports";

import { FUNNEL_BAR_RADIUS, SHARE_BAR_RADIUS } from "./chartTheme";

const SIZE = {
  s: { className: "block h-12 w-full", radius: SHARE_BAR_RADIUS },
  l: { className: "block h-28 w-full", radius: FUNNEL_BAR_RADIUS },
} as const;

const TONE: Record<BarTone, string> = {
  "stone-light": "fill-stone-light",
  "brand-mid": "fill-brand-mid",
  "primary-mid": "fill-primary-mid",
  primary: "fill-primary",
};

/** A decorative horizontal bar, `share` in percent of the track; `s` for service rows, `l` for the funnel. */
export function ShareBar({
  share,
  size = "s",
  tone = "primary-mid",
}: {
  share: number;
  size?: "s" | "l";
  tone?: BarTone;
}) {
  const width = Math.min(100, Math.max(0, Math.round(share)));
  const { className, radius } = SIZE[size];
  return (
    <svg aria-hidden="true" focusable="false" className={className}>
      <rect width="100%" height="100%" rx={radius} className="fill-segment-bg" />
      {width > 0 && <rect width={`${width}%`} height="100%" rx={radius} className={TONE[tone]} />}
    </svg>
  );
}
