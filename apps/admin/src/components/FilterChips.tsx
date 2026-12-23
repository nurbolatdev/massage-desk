const CHIP = "h-target-s rounded-full border px-14 text-body font-semibold";
const CHIP_ON = "border-ink bg-ink text-surface";
const CHIP_OFF = "border-border-strong bg-surface text-ink";

/** A row of filter chips; the selected one is pressed. */
export function FilterChips<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (next: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-8">
      {options.map((option) => {
        const on = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={on}
            className={`${CHIP} ${on ? CHIP_ON : CHIP_OFF}`}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
