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
