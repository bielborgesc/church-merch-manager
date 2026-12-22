import type { PaymentStatus } from '../../api/types';

const STYLES: Record<PaymentStatus, { label: string; className: string }> = {
  paid: { label: 'Pago', className: 'bg-success-soft text-success' },
  partial: { label: 'Parcial', className: 'bg-warning-soft text-warning' },
  unpaid: { label: 'Não pago', className: 'bg-danger-soft text-danger' },
};

export function StatusBadge({ status }: { status: PaymentStatus }) {
  const style = STYLES[status];
  return (
    <span className={`inline-flex h-6 items-center rounded-full px-2.5 text-[13px] font-semibold ${style.className}`}>
      {style.label}
    </span>
  );
}
