interface ChipOption<T extends string> {
  value: T;
  label: string;
  count?: number;
}

interface ChipGroupProps<T extends string> {
  label: string;
  options: ChipOption<T>[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
}

/** One-choice filter. Scrolls sideways on narrow screens instead of wrapping. */
export function ChipGroup<T extends string>({ label, options, value, onChange, className = '' }: ChipGroupProps<T>) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={`-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] lg:mx-0 lg:flex-wrap lg:px-0 ${className}`}
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(option.value)}
            className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-4 text-[15px] font-medium transition-colors ${
              selected ? 'bg-ink text-bg' : 'bg-fill text-ink hover:bg-fill-strong'
            }`}
          >
            {option.label}
            {option.count !== undefined && (
              <span className={`tabular text-[13px] ${selected ? 'opacity-75' : 'text-muted'}`}>{option.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
