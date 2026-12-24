import { WEBHOOK_COLUMNS, WEBHOOKS_LABEL, type WebhookRow } from "@/lib/data/webhooks";

import { StatusChip } from "./StatusChip";

const TH = "border-b border-line px-14 py-12 text-left text-secondary text-muted";
const TD = "border-b border-divider px-14 py-12 text-body font-normal text-ink";

export function WebhookLogTable({ rows }: { rows: readonly WebhookRow[] }) {
  return (
    // Focusable: a narrow screen scrolls the table, and nothing inside takes focus.
    <div
      tabIndex={0}
      role="group"
      aria-label={WEBHOOKS_LABEL}
      className="overflow-x-auto rounded-12 border border-line -outline-offset-3"
    >
      <table className="w-full min-w-content border-collapse">
        <caption className="sr-only">{WEBHOOKS_LABEL}</caption>
        <thead>
          <tr>
            {Object.values(WEBHOOK_COLUMNS).map((column) => (
              <th key={column} scope="col" className={TH}>
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              <td className={`${TD} whitespace-nowrap`}>{row.time}</td>
              <td className={TD}>{row.kind}</td>
              <td className={TD}>
                <StatusChip label={row.signature.label} tone={row.signature.tone} />
              </td>
              <td className={TD}>
                <StatusChip label={row.status.label} tone={row.status.tone} />
                {row.reason !== null && (
                  <span className="block pt-4 text-secondary font-normal text-muted">
                    {row.reason}
                  </span>
                )}
              </td>
              <td className={`${TD} whitespace-nowrap`}>{row.duration}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
