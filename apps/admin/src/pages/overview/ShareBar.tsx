import { SHARE_BAR_RADIUS } from "./chartTheme";

/** A decorative horizontal bar, `share` in percent of the track; the funnel in the next slice reuses it. */
export function ShareBar({ share }: { share: number }) {
  const width = Math.min(100, Math.max(0, Math.round(share)));
  return (
    <svg aria-hidden="true" focusable="false" className="block h-12 w-full">
      <rect width="100%" height="100%" rx={SHARE_BAR_RADIUS} className="fill-segment-bg" />
      {width > 0 && (
        <rect width={`${width}%`} height="100%" rx={SHARE_BAR_RADIUS} className="fill-primary-mid" />
      )}
    </svg>
  );
}
