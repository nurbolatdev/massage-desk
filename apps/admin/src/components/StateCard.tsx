import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { icon } from "@/components/icon";
import { cn } from "@/lib/utils";

type StateCardProps = {
  icon: LucideIcon;
  title: string;
  text: string;
  action?: ReactNode;
  /** Drops the card frame when the state already sits inside a card. */
  bare?: boolean;
};

export function StateCard({ icon: Icon, title, text, action, bare = false }: StateCardProps) {
  return (
    <div
      className={cn(
        "flex flex-col justify-center gap-12 p-24",
        !bare && "rounded-16 border border-line bg-surface",
      )}
    >
      <div className="flex flex-col items-center gap-10 text-center">
        <span className="flex size-56 items-center justify-center rounded-16 bg-bg-page text-primary">
          <Icon size={icon.state} strokeWidth={icon.stroke} aria-hidden="true" />
        </span>
        <h2 className="text-subtitle text-ink">{title}</h2>
        <p className="max-w-state-text text-body text-muted">{text}</p>
        {action}
      </div>
    </div>
  );
}
