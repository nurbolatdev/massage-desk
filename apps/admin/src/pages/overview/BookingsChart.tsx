import {
  Bar,
  BarChart,
  LabelList,
  Rectangle,
  ResponsiveContainer,
  XAxis,
  YAxis,
  type XAxisTickContentProps,
} from "recharts";

import {
  BOT_SERIES,
  MANUAL_SERIES,
  TOTAL_COLUMN,
  bookingsColumn,
  bookingsTitle,
  dayBars,
  type DailyBookings,
} from "@/lib/data/reports";
import type { StatsPeriod } from "@/lib/data/stats";

import { BAR_TOP_RADIUS, CHART_COLOR, CHART_MARGIN, xAxisHeight } from "./chartTheme";
import { ReportCard } from "./ReportCard";

function renderTick({ x, y, payload }: XAxisTickContentProps) {
  return (
    <text x={x} y={y} dy="1em" textAnchor="middle" className="fill-muted text-secondary font-normal">
      {String(payload.value)}
    </text>
  );
}

/** Bookings per day (week) or per week (month, quarter), bot and manual stacked; the numbers are also in a hidden table. */
export function BookingsChart({
  period,
  days,
}: {
  period: StatsPeriod;
  days: readonly DailyBookings[];
}) {
  const bars = dayBars(period, days);
  const title = bookingsTitle(period);

  const legend = (
    <ul className="flex gap-14 text-secondary font-normal text-muted">
      <li className="flex items-center gap-6">
        <span aria-hidden="true" className="size-10 rounded-4 bg-primary" />
        {BOT_SERIES}
      </li>
      <li className="flex items-center gap-6">
        <span aria-hidden="true" className="size-10 rounded-4 bg-manual-border" />
        {MANUAL_SERIES}
      </li>
    </ul>
  );

  return (
    <ReportCard title={title} aside={legend}>
      <div aria-hidden="true" className="h-chart">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={bars}
            margin={CHART_MARGIN}
            barCategoryGap="30%"
            accessibilityLayer={false}
          >
            <XAxis
              dataKey="label"
              height={xAxisHeight()}
              tickLine={false}
              axisLine={{ stroke: CHART_COLOR.line }}
              interval="preserveStartEnd"
              tick={renderTick}
            />
            <YAxis hide allowDecimals={false} />
            <Bar dataKey="bot" stackId="day" fill={CHART_COLOR.bot} isAnimationActive={false} />
            {/* Custom shape keeps 0-height bars in LabelList so total "0" and bot-only totals still render. */}
            <Bar
              dataKey="manual"
              stackId="day"
              fill={CHART_COLOR.manual}
              radius={BAR_TOP_RADIUS}
              isAnimationActive={false}
              shape={<Rectangle />}
            >
              <LabelList dataKey="total" position="top" className="fill-text-strong text-label" />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <table className="sr-only">
        <caption>{title}</caption>
        <thead>
          <tr>
            <th scope="col">{bookingsColumn(period)}</th>
            <th scope="col">{BOT_SERIES}</th>
            <th scope="col">{MANUAL_SERIES}</th>
            <th scope="col">{TOTAL_COLUMN}</th>
          </tr>
        </thead>
        <tbody>
          {bars.map((bar) => (
            <tr key={bar.key}>
              <th scope="row">{bar.title}</th>
              <td>{bar.bot}</td>
              <td>{bar.manual}</td>
              <td>{bar.total}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </ReportCard>
  );
}
