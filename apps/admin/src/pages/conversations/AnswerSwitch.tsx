import { ANSWERS_GROUP_LABEL, ANSWERS_LABEL, AUTHOR_LABEL } from "@/lib/data/conversations";
import { cn } from "@/lib/utils";

const OPTIONS = [
  { humanMode: false, label: AUTHOR_LABEL.bot, selected: "bg-primary text-surface" },
  { humanMode: true, label: AUTHOR_LABEL.master, selected: "bg-ink text-surface" },
];

type AnswerSwitchProps = {
  humanMode: boolean;
  disabled: boolean;
  onChange: (humanMode: boolean) => void;
};

/** Who answers the client. `aria-disabled` keeps the focus on the pressed button. */
export function AnswerSwitch({ humanMode, disabled, onChange }: AnswerSwitchProps) {
  return (
    <div
      role="group"
      aria-label={ANSWERS_GROUP_LABEL}
      className="flex flex-wrap items-center gap-8 text-secondary text-muted"
    >
      {ANSWERS_LABEL}
      <div className="flex rounded-10 bg-segment-bg p-4">
        {OPTIONS.map((option) => {
          const pressed = option.humanMode === humanMode;
          return (
            <button
              key={option.label}
              type="button"
              aria-pressed={pressed}
              aria-disabled={disabled}
              className={cn(
                "h-target rounded-8 px-14 text-body font-bold",
                pressed ? option.selected : disabled ? "text-neutral-fg" : "text-ink",
              )}
              onClick={() => {
                if (pressed || disabled) return;
                onChange(option.humanMode);
              }}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
