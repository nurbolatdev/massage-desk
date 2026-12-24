import type { ChipTone } from "@/lib/data/webhooks";

const TONES: Record<ChipTone, string> = {
  success: "bg-primary-soft text-primary-strong",
  danger: "bg-danger-soft text-danger-strong",
  neutral: "bg-neutral-soft text-neutral-strong",
  info: "bg-info-soft text-info-strong",
};

export function StatusChip({ label, tone }: { label: string; tone: ChipTone }) {
  return (
    <span className={`inline-block whitespace-nowrap rounded-6 px-8 py-4 text-label ${TONES[tone]}`}>
      {label}
    </span>
  );
}
