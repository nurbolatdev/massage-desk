// Recharts and SVG take colours and geometry as attributes; colours are theme variables, numbers are from the DESIGN.md scale.

/** Series and axis colours as theme variables (the same tokens as bg-primary, bg-manual-border, border-line). */
export const CHART_COLOR = {
  bot: "var(--color-primary)",
  manual: "var(--color-manual-border)",
  line: "var(--color-line)",
} as const;

/** Rounded top corners of a bar (radius-4). */
export const BAR_TOP_RADIUS: [number, number, number, number] = [4, 4, 0, 0];

/** Chart margins; the top leaves room for the totals (spacing-20). */
export const CHART_MARGIN = { top: 20, right: 0, bottom: 0, left: 0 } as const;

/** Corner radius of a share bar (radius-6). */
export const SHARE_BAR_RADIUS = 6;

/** Corner radius of a funnel bar (radius-8). */
export const FUNNEL_BAR_RADIUS = 8;

/** Height of the X axis in rem (spacing-32), so the tick labels keep their room when the system font grows. */
const X_AXIS_HEIGHT_REM = 2;

/** X axis height in pixels, from the current root font size. */
export function xAxisHeight(): number {
  const rootFont = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
  return X_AXIS_HEIGHT_REM * (Number.isFinite(rootFont) ? rootFont : 16);
}
