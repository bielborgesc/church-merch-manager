import { useCallback, useRef, useState, type ReactNode } from 'react';
import { CircleAlert, CircleCheck } from 'lucide-react';
import { ToastContext, type ToastTone } from './toastContext';

interface ToastMessage {
  id: number;
  text: string;
  tone: ToastTone;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const nextId = useRef(0);

  const show = useCallback((text: string, tone: ToastTone = 'success') => {
    const id = ++nextId.current;
    setToasts((current) => [...current.slice(-2), { id, text, tone }]);
    window.setTimeout(() => setToasts((current) => current.filter((toast) => toast.id !== id)), 3200);
  }, []);

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-[calc(96px+env(safe-area-inset-bottom,0px))] z-[60] flex flex-col items-center gap-2 px-4 lg:bottom-8"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role={toast.tone === 'error' ? 'alert' : 'status'}
            className="flex max-w-sm animate-[toast-in_260ms_var(--ease-out-ios)] items-center gap-2.5 rounded-2xl bg-ink px-4 py-3 text-[15px] font-medium text-bg shadow-raised motion-reduce:animate-none"
          >
            {toast.tone === 'success' ? (
              <CircleCheck aria-hidden className="size-5 shrink-0 text-success-soft" />
            ) : (
              <CircleAlert aria-hidden className="size-5 shrink-0 text-danger-soft" />
            )}
            {toast.text}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
