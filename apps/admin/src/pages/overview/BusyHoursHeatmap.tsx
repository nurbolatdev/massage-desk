import {
  DAY_COLUMN,
  HEAT_LEGEND,
  HEAT_LEVEL_LABELS,
  HEATMAP_TITLE,
  heatmap,
  hourText,
  type BusyHours,
  type HeatLevel,
} from "@/lib/data/reports";

import { ReportCard } from "./ReportCard";

const HEAT_CLASS: Record<HeatLevel, string> = {
  0: "bg-bg-page text-ink",
  1: "bg-on-primary-muted text-ink",
  2: "bg-stone-light text-ink",
  3: "bg-primary-mid text-surface",
};

const SWATCH_CLASS: Record<HeatLevel, string> = {
  0: "bg-bg-page border border-line",
  1: "bg-on-primary-muted",
  2: "bg-stone-light",
  3: "bg-primary-mid",
};

const LEVELS: readonly HeatLevel[] = [0, 1, 2, 3];

/** Bookings per weekday and hour; the numbers are also in a hidden table. */
export function BusyHoursHeatmap({
  busyHours,
}: {
  busyHours: readonly BusyHours[];
}) {
  const map = heatmap(busyHours);
  return (
    <ReportCard title={HEATMAP_TITLE}>
      <div className="overflow-x-auto">
        <div
          aria-hidden="true"
          className="flex min-w-heatmap-min flex-col gap-4 text-label text-muted"
        >
          <div className="flex gap-4">
            <span className="w-32 shrink-0" />
            {map.hours.map((hour) => (
              <span
                key={hour}
                className="min-w-0 flex-1 text-center font-normal"
              >
                {hour}
              </span>
            ))}
          </div>
          {map.rows.map((row) => (
            <div key={row.weekday} className="flex gap-4">
              <span className="flex w-32 shrink-0 items-center justify-center">
                {row.label}
              </span>
              {row.cells.map((cell) => (
                <span
                  key={cell.hour}
                  className={`flex h-heat-cell min-w-0 flex-1 items-center justify-center rounded-6 ${HEAT_CLASS[cell.level]}`}
                >
                  {cell.count > 0 ? cell.count : ""}
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>
      <div
        aria-hidden="true"
        className="flex flex-wrap items-center gap-12 text-secondary font-normal text-muted"
      >
        <span>{HEAT_LEGEND}</span>
        {LEVELS.map((level) => (
          <span key={level} className="flex items-center gap-6">
            <span className={`size-14 rounded-4 ${SWATCH_CLASS[level]}`} />
            {HEAT_LEVEL_LABELS[level]}
          </span>
        ))}
      </div>
      <p className="text-secondary font-normal text-muted">{map.peak}</p>
      <table className="sr-only">
        <caption>{HEATMAP_TITLE}</caption>
        <thead>
          <tr>
            <th scope="col">{DAY_COLUMN}</th>
            {map.hours.map((hour) => (
              <th key={hour} scope="col">
                {hourText(hour)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {map.rows.map((row) => (
            <tr key={row.weekday}>
              <th scope="row">{row.title}</th>
              {row.cells.map((cell) => (
                <td key={cell.hour}>{cell.count}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </ReportCard>
  );
}
