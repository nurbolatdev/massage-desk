import {
  REPEAT_TITLE,
  SERVICES_TITLE,
  repeatValue,
  serviceRows,
  type RepeatClients,
  type ServiceRevenueItem,
} from "@/lib/data/reports";

import { ReportCard } from "./ReportCard";
import { ShareBar } from "./ShareBar";

/** Revenue and booking count by service, plus the share of repeat clients at the bottom. */
export function ServiceRevenue({
  services,
  repeatClients,
}: {
  services: readonly ServiceRevenueItem[];
  repeatClients: RepeatClients;
}) {
  const rows = serviceRows(services);

  return (
    <ReportCard title={SERVICES_TITLE}>
      <ul className="flex flex-col gap-14">
        {rows.map((row) => (
          <li key={row.id} className="flex flex-col gap-6">
            <div className="flex flex-wrap justify-between gap-8 text-body">
              <span className="font-semibold text-ink">{row.name}</span>
              <span className="font-normal text-muted">
                {row.count} · <strong className="font-bold text-ink">{row.sum}</strong>
              </span>
            </div>
            <ShareBar share={row.share} />
          </li>
        ))}
      </ul>
      <p className="mt-auto flex justify-between gap-8 border-t border-line pt-12 text-body">
        <span className="font-normal text-muted">{REPEAT_TITLE}</span>
        <strong className="font-bold text-ink">{repeatValue(repeatClients)}</strong>
      </p>
    </ReportCard>
  );
}
