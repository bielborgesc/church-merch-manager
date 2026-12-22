import { useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

interface SheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: ReactNode;
  children: ReactNode;
  /** Pinned under the content, above the home indicator. Usually the main action. */
  footer?: ReactNode;
}

/**
 * Bottom sheet on phones, centered panel on desktop. Built on <dialog>, so focus
 * stays inside, Esc closes it and the page behind is inert for free.
 */
export function Sheet({ open, onClose, title, description, children, footer }: SheetProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      className="sheet"
      aria-labelledby={titleId}
      onClose={onClose}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        // A click on the backdrop lands on the dialog element itself.
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[inherit] flex-col">
        <div aria-hidden className="mx-auto mt-2 h-1.5 w-10 shrink-0 rounded-full bg-fill-strong lg:hidden" />
        <header className="flex shrink-0 items-start gap-3 px-5 pt-3 pb-2 lg:pt-5">
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="font-display text-[26px] leading-tight font-bold tracking-[-0.01em] text-balance">
              {title}
            </h2>
            {description && <div className="mt-0.5 text-[15px] text-muted">{description}</div>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="-mr-2 grid size-11 shrink-0 place-items-center rounded-full text-muted transition-colors hover:bg-fill active:bg-fill-strong"
          >
            <X aria-hidden className="size-6" />
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-4">{open && children}</div>
        {footer && (
          <div className="shrink-0 border-t border-line px-5 pt-3 pb-[calc(12px+env(safe-area-inset-bottom,0px))]">
            {footer}
          </div>
        )}
      </div>
    </dialog>
  );
}
