import type { ReactNode } from 'react';

interface SectionProps {
  title?: string;
  trailing?: ReactNode;
  children: ReactNode;
  className?: string;
}

/** Grouped block: a small heading over a rounded surface, like a settings list. */
export function Section({ title, trailing, children, className = '' }: SectionProps) {
  return (
    <section className={className}>
      {(title || trailing) && (
        <div className="mb-2 flex min-h-6 items-end justify-between px-1">
          {title && <h2 className="text-[15px] font-semibold text-muted">{title}</h2>}
          {trailing}
        </div>
      )}
      <div className="overflow-hidden rounded-2xl bg-surface">{children}</div>
    </section>
  );
}
