import { useId, type ReactNode } from "react";

const CARD_CLASS = "flex flex-col gap-14 rounded-16 border border-line bg-surface p-20";

/** A titled report card of the overview page; `aside` sits on the right of the title (for example a legend). */
export function ReportCard({
  title,
  aside,
  children,
}: {
  title: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={CARD_CLASS}>
      <div className="flex flex-wrap items-center justify-between gap-12">
        <h2 id={id} className="text-subtitle text-ink">
          {title}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** Loading frames for the two rows of report cards; decorative, the page already announces loading once. */
export function ReportsSkeleton() {
  return (
    <>
      {[0, 1].map((row) => (
        <div key={row} aria-hidden="true" className="grid cols-chart gap-16">
          {[0, 1].map((index) => (
            <div key={index} className={CARD_CLASS}>
              <div className="h-16 w-2/5 rounded-6 bg-segment-bg" />
              <div className="h-chart rounded-8 bg-segment-bg" />
            </div>
          ))}
        </div>
      ))}
    </>
  );
}
