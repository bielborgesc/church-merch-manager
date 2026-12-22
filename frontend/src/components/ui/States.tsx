import type { ReactNode } from 'react';
import { RotateCw, WifiOff } from 'lucide-react';
import { Button } from './Button';
import { ApiError } from '../../api/client';

export function LoadingRows({ rows = 6, label = 'Carregando' }: { rows?: number; label?: string }) {
  return (
    <div role="status" aria-label={label} className="overflow-hidden rounded-2xl bg-surface">
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="flex items-center gap-3 border-b border-line px-4 py-4 last:border-0">
          <div className="flex-1 space-y-2">
            <div className="h-4 w-2/5 animate-pulse rounded bg-fill" />
            <div className="h-3 w-3/5 animate-pulse rounded bg-fill" />
          </div>
          <div className="h-6 w-16 animate-pulse rounded-full bg-fill" />
        </div>
      ))}
    </div>
  );
}

interface EmptyStateProps {
  icon: ReactNode;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
}

export function EmptyState({ icon, title, description, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center">
      <div className="mb-4 grid size-14 place-items-center rounded-2xl bg-fill text-muted">{icon}</div>
      <p className="font-display text-[22px] font-bold text-balance">{title}</p>
      {description && <p className="mt-1 max-w-xs text-[15px] text-muted text-pretty">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const message =
    error instanceof ApiError ? error.message : 'Não foi possível carregar. Confira a internet e tente de novo.';
  return (
    <div role="alert" className="flex flex-col items-center px-6 py-14 text-center">
      <div className="mb-4 grid size-14 place-items-center rounded-2xl bg-danger-soft text-danger">
        <WifiOff aria-hidden className="size-7" />
      </div>
      <p className="font-display text-[22px] font-bold">Não deu para carregar</p>
      <p className="mt-1 max-w-xs text-[15px] text-muted">{message}</p>
      <Button variant="secondary" className="mt-5" icon={<RotateCw aria-hidden className="size-4" />} onClick={onRetry}>
        Tentar de novo
      </Button>
    </div>
  );
}
