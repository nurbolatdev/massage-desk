import { User } from "lucide-react";

import { icon } from "@/components/icon";
import { clientInitials } from "@/lib/data/clients";

const SIZE_STYLES = {
  row: {
    box: "size-skeleton-avatar text-secondary",
    colors: "bg-primary-soft text-primary-strong",
    icon: icon.button,
  },
  card: {
    box: "size-48 text-subtitle",
    colors: "bg-primary text-surface",
    icon: icon.state,
  },
} as const;

const ATTENTION_COLORS = "bg-accent text-on-accent";

/** Circular client avatar showing initials or a fallback user icon when name is absent. */
export function ClientAvatar({
  name,
  size = "row",
  tone = "default",
}: {
  name: string | null;
  size?: "row" | "card";
  tone?: "default" | "attention";
}) {
  const initials = clientInitials(name);
  const style = SIZE_STYLES[size];
  const colors = tone === "attention" ? ATTENTION_COLORS : style.colors;
  return (
    <span
      aria-hidden="true"
      className={`flex shrink-0 items-center justify-center rounded-full font-extrabold ${style.box} ${colors}`}
    >
      {initials || <User size={style.icon} strokeWidth={icon.stroke} />}
    </span>
  );
}
