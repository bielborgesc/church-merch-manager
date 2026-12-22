import { Phone, UserRound } from 'lucide-react';
import type { DuplicateMatch } from '../../api/types';
import { Button } from '../../components/ui/Button';
import { Sheet } from '../../components/ui/Sheet';
import { formatPhone } from '../../lib/phone';

interface DuplicateSheetProps {
  matches: DuplicateMatch[];
  typedName: string;
  saving: boolean;
  onUseExisting: (match: DuplicateMatch) => void;
  onCreateAnyway: () => void;
  onClose: () => void;
}

/** RN-05 and RN-06: show who already exists before creating someone twice. */
export function DuplicateSheet({ matches, typedName, saving, onUseExisting, onCreateAnyway, onClose }: DuplicateSheetProps) {
  const samePhone = matches.some((match) => match.reason === 'same_phone');
  return (
    <Sheet
      open={matches.length > 0}
      onClose={onClose}
      title={samePhone ? 'Esse telefone já está cadastrado' : 'Essa pessoa já existe?'}
      description={
        samePhone
          ? 'Provavelmente é a mesma pessoa. Use o cadastro que já existe.'
          : `Encontramos nomes parecidos com “${typedName}”.`
      }
      footer={
        <Button variant="ghost" fullWidth loading={saving} onClick={onCreateAnyway}>
          Não é ninguém daqui, cadastrar “{typedName}”
        </Button>
      }
    >
      <ul className="space-y-2">
        {matches.map((match) => (
          <li key={match.id} className="flex items-center gap-3 rounded-2xl bg-fill/70 p-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-surface text-muted">
              {match.reason === 'same_phone' ? <Phone aria-hidden className="size-5" /> : <UserRound aria-hidden className="size-5" />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[17px] font-semibold">{match.name}</span>
              <span className="block text-[14px] text-muted">{formatPhone(match.phone) || 'Sem telefone'}</span>
            </span>
            <Button onClick={() => onUseExisting(match)} disabled={saving}>
              Usar
            </Button>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}
