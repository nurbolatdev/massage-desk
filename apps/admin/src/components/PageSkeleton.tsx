import { cn } from "@/lib/utils";

const rows = [0, 1, 2, 3];

export function PageSkeleton({
  fullPage = false,
  bare = false,
}: {
  fullPage?: boolean;
  /** Drops the card frame when the skeleton already sits inside a card. */
  bare?: boolean;
}) {
  return (
    <div
      aria-busy="true"
      className={cn(fullPage && "flex min-h-screen flex-col justify-center bg-bg-page px-32 py-28")}
    >
      <div
        className={cn(
          "flex flex-col gap-12 p-24",
          !bare && "rounded-16 border border-line bg-surface",
        )}
      >
        {rows.map((row) => (
          <div key={row} className="flex items-center gap-12" aria-hidden="true">
            <div className="size-skeleton-avatar rounded-full bg-segment-bg" />
            <div className="flex flex-1 flex-col gap-6">
              <div className="h-14 w-3/5 rounded-6 bg-segment-bg" />
              <div className="h-10 w-7/20 rounded-6 bg-segment-bg" />
            </div>
            <div className="h-14 w-skeleton-bar rounded-6 bg-segment-bg" />
          </div>
        ))}
      </div>
      <span className="sr-only">Загрузка…</span>
    </div>
  );
}
