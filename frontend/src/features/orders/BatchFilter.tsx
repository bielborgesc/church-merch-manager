import type { Campaign } from '../../api/types';
import { ChipGroup } from '../../components/ui/ChipGroup';
import { batchLabel } from '../../lib/catalog';

export const ALL_BATCHES = 'all';

/** "Todos · 1º lote · 2º lote…" filter used by lists and the summary. */
export function BatchFilter({
  campaign,
  value,
  onChange,
  className,
}: {
  campaign: Campaign;
  value: string;
  onChange: (value: string) => void;
  className?: string;
}) {
  const options = [
    { value: ALL_BATCHES, label: 'Todos os lotes' },
    ...campaign.batches.map((batch) => ({ value: batch.id, label: batchLabel(batch.number) })),
  ];
  return <ChipGroup label="Lote" options={options} value={value} onChange={onChange} className={className} />;
}
