import { WEBHOOK_STATUS_LABEL, type WebhookStatus } from "@/lib/data/webhooks";

import { StatusChip } from "./StatusChip";

export function WebhookStatusCard({ status }: { status: WebhookStatus }) {
  return (
    <section
      aria-label={WEBHOOK_STATUS_LABEL}
      className="flex w-full max-w-form flex-col items-start gap-8 rounded-16 border border-line bg-surface px-20 py-16"
    >
      <h2 className="text-body font-semibold text-muted">{WEBHOOK_STATUS_LABEL}</h2>
      <StatusChip label={status.label} tone={status.tone} />
      <p className="text-secondary font-normal text-text-strong">{status.text}</p>
    </section>
  );
}
