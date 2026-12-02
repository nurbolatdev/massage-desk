import { NO_DATA, type Kpi, type KpiTone } from "@/lib/data/stats";

const CARD_FRAME = "flex flex-col gap-6 rounded-16 border border-line bg-surface px-20 py-16";

const TONE: Record<KpiTone, string> = {
  good: "text-primary-strong",
  attention: "text-accent-strong",
  neutral: "text-muted",
};

/** Digit groups may wrap between each other; the sign stays with the last group. */
function wrappableValue(value: string): string {
  return value.replace(/(?<=\d)\u00a0(?=\d)/g, " ");
}

const SKELETON_CARDS = [0, 1, 2, 3, 4] as const;

/** Row of dashboard KPI cards with notes and tones. */
export function KpiCards({ items }: { items: readonly Kpi[] }) {
  return (
    <dl className="grid cols-kpi gap-14">
      {items.map(({ label, value, note, tone }) => (
        <div key={label} className={CARD_FRAME}>
          <dt className="text-body font-semibold text-muted">{label}</dt>
          {value === null ? (
            <dd className="text-subtitle text-muted">{NO_DATA}</dd>
          ) : (
            <dd className="text-title text-ink wrap-break-word">{wrappableValue(value)}</dd>
          )}
          {note !== null && (
            <dd className={`text-secondary font-bold ${TONE[tone]}`}>{note}</dd>
          )}
        </div>
      ))}
    </dl>
  );
}

/** Loading placeholder for the row of five KPI cards. */
export function KpiCardsSkeleton() {
  return (
    <div aria-busy="true" className="grid cols-kpi gap-14">
      {SKELETON_CARDS.map((card) => (
        <div key={card} className={CARD_FRAME}>
          <div aria-hidden="true" className="h-14 w-1/2 rounded-6 bg-segment-bg" />
          <div aria-hidden="true" className="h-32 w-3/5 rounded-6 bg-segment-bg" />
          <div aria-hidden="true" className="h-12 w-4/5 rounded-6 bg-segment-bg" />
        </div>
      ))}
      <span className="sr-only">Загрузка…</span>
    </div>
  );
}
