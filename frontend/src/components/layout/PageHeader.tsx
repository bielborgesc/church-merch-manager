import type { ReactNode } from 'react';

interface PageHeaderProps {
  title: string;
  subtitle?: ReactNode;
  /** Small actions on the right of the title (icon buttons, a link). */
  trailing?: ReactNode;
  /** Back link or close button above the title. */
  leading?: ReactNode;
}

/** Large title, the way phone apps open a screen. */
export function PageHeader({ title, subtitle, trailing, leading }: PageHeaderProps) {
  return (
    <header className="pt-safe">
      {leading && <div className="-ml-2 flex min-h-11 items-center pt-1">{leading}</div>}
      <div className={`flex items-end gap-3 ${leading ? 'pt-1' : 'pt-6 lg:pt-10'}`}>
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-[34px] leading-[1.05] font-bold tracking-[-0.01em] text-balance lg:text-[40px]">
            {title}
          </h1>
          {subtitle && <div className="mt-1 text-[15px] text-muted">{subtitle}</div>}
        </div>
        {trailing && <div className="flex shrink-0 items-center gap-1 pb-0.5">{trailing}</div>}
      </div>
    </header>
  );
}
