import { useState } from 'react';
import type { PixKeyType } from '../../api/types';
import { ChipGroup } from '../../components/ui/ChipGroup';
import { TextField } from '../../components/ui/TextField';
import { CHARGE_VARIABLES, renderChargeMessage } from '../../lib/messages';
import { normalizePixKey, PIX_KEY_ERROR, PIX_KEY_TYPES } from '../../lib/pix';
import { MessageTemplateField } from './MessageTemplateField';

/** Pix as typed in the form. An empty key means "no Pix" (RN-20). */
export interface PixDraft {
  keyType: PixKeyType;
  key: string;
  holder: string;
  bank: string;
}

const PREVIEW_PERSON = 'Ana Souza';
const PREVIEW_DUE_CENTS = 4500;

interface PixFieldsProps {
  pix: PixDraft;
  template: string;
  eventName: string;
  onPixChange: (changes: Partial<PixDraft>) => void;
  onTemplateChange: (template: string) => void;
}

export function PixFields({ pix, template, eventName, onPixChange, onTemplateChange }: PixFieldsProps) {
  const [keyTouched, setKeyTouched] = useState(false);
  const type = PIX_KEY_TYPES.find((option) => option.value === pix.keyType) ?? PIX_KEY_TYPES[0];
  const hasKey = pix.key.trim() !== '';
  const normalizedKey = hasKey ? normalizePixKey(pix.keyType, pix.key) : null;
  const keyError = hasKey && keyTouched && !normalizedKey ? PIX_KEY_ERROR[pix.keyType] : undefined;

  const preview = renderChargeMessage(
    {
      name: eventName || 'do evento',
      chargeMessageTemplate: template,
      pix: normalizedKey ? { keyType: pix.keyType, key: normalizedKey, holder: pix.holder.trim(), bank: null } : null,
    },
    PREVIEW_PERSON,
    PREVIEW_DUE_CENTS,
  );

  return (
    <div className="space-y-4 p-4">
      <div>
        <p aria-hidden className="mb-1.5 text-[15px] font-medium">
          Tipo de chave
        </p>
        <ChipGroup<PixKeyType>
          label="Tipo de chave"
          value={pix.keyType}
          onChange={(keyType) => {
            setKeyTouched(false);
            onPixChange({ keyType });
          }}
          options={PIX_KEY_TYPES.map((option) => ({ value: option.value, label: option.label }))}
        />
      </div>
      <TextField
        label="Chave Pix"
        inputMode={type.inputMode}
        type={pix.keyType === 'email' ? 'email' : 'text'}
        autoComplete="off"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        placeholder={type.placeholder}
        value={pix.key}
        error={keyError}
        hint="Deixe vazio se a campanha não recebe por Pix."
        onBlur={() => setKeyTouched(true)}
        onChange={(event) => onPixChange({ key: event.target.value })}
      />
      {hasKey && (
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="Titular"
            autoComplete="off"
            hint="Como aparece no banco de quem paga."
            value={pix.holder}
            onChange={(event) => onPixChange({ holder: event.target.value })}
          />
          <TextField label="Banco (opcional)" autoComplete="off" value={pix.bank} onChange={(event) => onPixChange({ bank: event.target.value })} />
        </div>
      )}

      <MessageTemplateField
        id="charge-template"
        label="Mensagem de cobrança"
        template={template}
        variables={CHARGE_VARIABLES}
        preview={preview}
        onChange={onTemplateChange}
      />
    </div>
  );
}
