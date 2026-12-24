import { TAG_LABEL } from "@/lib/data/conversations";
import { cn } from "@/lib/utils";

type WaitingBadgeProps = { count: number | undefined; className?: string };

export function WaitingBadge({ count, className }: WaitingBadgeProps) {
  if (!count) {
    return null;
  }
  return (
    <span
      className={cn(
        "shrink-0 rounded-full bg-accent px-8 py-2 text-secondary font-extrabold text-on-accent",
        className,
      )}
    >
      <span aria-hidden="true">{count}</span>
      <span className="sr-only">{`${TAG_LABEL.help}: ${count}`}</span>
    </span>
  );
}
