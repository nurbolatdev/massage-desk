import {
  conversionText,
  FUNNEL_TITLE,
  funnelRows,
  handedText,
  type Funnel,
} from "@/lib/data/reports";

import { ReportCard } from "./ReportCard";
import { ShareBar } from "./ShareBar";

/**
 * From the first message to the visit, as a share of those who wrote;
 * «нет данных» where the server does not record a step.
 */
export function ConversionFunnel({ funnel }: { funnel: Funnel }) {
  return (
    <ReportCard title={FUNNEL_TITLE}>
      <ul className="grid cols-funnel items-center gap-12">
        {funnelRows(funnel).map((row) => (
          <li
            key={row.key}
            className="col-span-full grid grid-cols-subgrid items-center text-body"
          >
            <span className="font-semibold text-ink">{row.label}</span>
            <ShareBar share={row.share} size="l" tone={row.tone} />
            <strong className="text-right font-bold text-ink">{row.value}</strong>
          </li>
        ))}
      </ul>
      <div className="mt-auto flex flex-wrap gap-10">
        <span className="rounded-8 bg-primary-soft px-10 py-6 text-secondary font-bold text-primary-strong">
          {conversionText(funnel.conversionPercent)}
        </span>
        <span className="rounded-8 bg-accent-soft px-10 py-6 text-secondary font-bold text-accent-strong">
          {handedText(funnel.handedToMaster)}
        </span>
      </div>
    </ReportCard>
  );
}
