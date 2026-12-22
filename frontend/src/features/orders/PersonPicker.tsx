import { useState } from 'react';
import { Check, UserPlus } from 'lucide-react';
import { usePeopleSearch } from '../../api/queries';
import type { Campaign, Person } from '../../api/types';
import { SearchField } from '../../components/ui/SearchField';
import { TextField } from '../../components/ui/TextField';
import { batchLabel } from '../../lib/catalog';
import { formatPhone } from '../../lib/phone';
import { capitalizeName } from '../../lib/text';

/** Either someone already registered, or a new person to register when the order is saved. */
export type PersonChoice = { kind: 'existing'; person: Person } | { kind: 'new'; name: string; phone: string };

interface PersonPickerProps {
  campaign: Campaign;
  value: PersonChoice | null;
  onChange: (value: PersonChoice | null) => void;
  phoneError?: string;
}

export function PersonPicker({ campaign, value, onChange, phoneError }: PersonPickerProps) {
  const [query, setQuery] = useState('');

  if (value?.kind === 'existing') {
    return <ChosenPerson campaign={campaign} person={value.person} onChange={() => onChange(null)} />;
  }

  if (value?.kind === 'new') {
    return (
      <div className="space-y-4 rounded-2xl bg-surface p-4">
        <div className="flex items-start justify-between gap-3">
          <p className="pt-1 text-[15px] font-semibold text-muted">Nova pessoa</p>
          <ChangeButton onClick={() => onChange(null)} />
        </div>
        <TextField
          label="Nome completo"
          autoComplete="off"
          autoCapitalize="words"
          value={value.name}
          onChange={(event) => onChange({ ...value, name: event.target.value })}
        />
        <TextField
          label="WhatsApp (opcional)"
          type="tel"
          inputMode="tel"
          autoComplete="off"
          placeholder="(00) 90000-0000"
          value={value.phone}
          error={phoneError}
          hint="Com DDD. Serve para cobrar pelo WhatsApp."
          onChange={(event) => onChange({ ...value, phone: event.target.value })}
        />
      </div>
    );
  }

  return <PersonSearch campaign={campaign} query={query} onQueryChange={setQuery} onChange={onChange} />;
}

function PersonSearch({
  campaign,
  query,
  onQueryChange,
  onChange,
}: {
  campaign: Campaign;
  query: string;
  onQueryChange: (query: string) => void;
  onChange: (value: PersonChoice) => void;
}) {
  const people = usePeopleSearch(query);
  const typed = capitalizeName(query);
  const results = typed.length >= 2 ? (people.data ?? []) : [];

  return (
    <div>
      <SearchField
        label="Nome de quem está pedindo"
        placeholder="Nome de quem está pedindo"
        autoCapitalize="words"
        value={query}
        onChange={onQueryChange}
      />
      {typed.length >= 2 && (
        <div className="mt-3 overflow-hidden rounded-2xl bg-surface">
          {results.length > 0 && (
            <>
              <p className="px-4 pt-3 pb-1 text-[13px] font-semibold text-muted">
                {results.length === 1 ? 'Já cadastrada. É esta pessoa?' : 'Já cadastradas. É alguma destas?'}
              </p>
              <ul>
                {results.slice(0, 6).map((person) => (
                  <li key={person.id} className="border-b border-line">
                    <button
                      type="button"
                      onClick={() => onChange({ kind: 'existing', person })}
                      className="flex min-h-[60px] w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-fill/60 active:bg-fill"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[17px] font-semibold">{person.name}</span>
                        <span className="block text-[14px] text-muted">
                          {formatPhone(person.phone) || 'Sem telefone'}
                          {person.orders.length > 0 && ` · pediu no ${ordersLabel(campaign, person)}`}
                        </span>
                      </span>
                      <span className="text-[15px] font-semibold text-brand dark:text-accent">Usar</span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          <button
            type="button"
            onClick={() => onChange({ kind: 'new', name: typed, phone: '' })}
            className="flex min-h-[60px] w-full items-center gap-3 px-4 py-2.5 text-left text-brand transition-colors hover:bg-fill/60 active:bg-fill dark:text-accent"
          >
            <UserPlus aria-hidden className="size-5 shrink-0" />
            <span className="min-w-0 flex-1 truncate text-[17px] font-semibold">Cadastrar “{typed}”</span>
          </button>
        </div>
      )}
    </div>
  );
}

function ordersLabel(campaign: Campaign, person: Person): string {
  return person.orders
    .map((order) => campaign.batches.find((batch) => batch.id === order.batchId))
    .filter((batch) => batch !== undefined)
    .map((batch) => batchLabel(batch.number))
    .join(' e ');
}

function ChosenPerson({ campaign, person, onChange }: { campaign: Campaign; person: Person; onChange: () => void }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-surface p-4">
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-success-soft text-success">
        <Check aria-hidden className="size-5" strokeWidth={2.5} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[17px] font-semibold">{person.name}</span>
        <span className="block text-[14px] text-muted">
          {formatPhone(person.phone) || 'Sem telefone'}
          {person.orders.length > 0 && ` · pediu no ${ordersLabel(campaign, person)}`}
        </span>
      </span>
      <ChangeButton onClick={onChange} />
    </div>
  );
}

function ChangeButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="-my-2 -mr-2 min-h-11 shrink-0 rounded-xl px-3 text-[15px] font-semibold text-brand hover:bg-brand-soft dark:text-accent"
    >
      Trocar
    </button>
  );
}
