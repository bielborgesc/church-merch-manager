import { useState } from 'react';
import { Check, Copy, ExternalLink } from 'lucide-react';
import type { Campaign } from '../../api/types';
import { TextField } from '../../components/ui/TextField';
import { CONFIRMATION_VARIABLES, renderConfirmationMessage } from '../../lib/messages';
import { SLUG_PATTERN, selfOrderUrl, toSlug } from '../../lib/slug';
import { MessageTemplateField } from './MessageTemplateField';

/** The public order page as typed in the form (RN-36). */
export interface SelfOrderDraft {
  enabled: boolean;
  slug: string;
  whatsAppPhone: string;
}

interface SelfOrderFieldsProps {
  draft: SelfOrderDraft;
  savedSlug: string;
  template: string;
  previewCampaign: Pick<Campaign, 'name' | 'pix'>;
  onChange: (changes: Partial<SelfOrderDraft>) => void;
  onTemplateChange: (template: string) => void;
}

export function SelfOrderFields({ draft, savedSlug, template, previewCampaign, onChange, onTemplateChange }: SelfOrderFieldsProps) {
  const slugError = draft.slug && !SLUG_PATTERN.test(draft.slug) ? 'De 3 a 40 letras minúsculas, números ou hífens.' : undefined;
  const preview = renderConfirmationMessage(
    { ...previewCampaign, confirmationMessageTemplate: template },
    { name: 'Ana Souza', code: 'K7QM4P', totalCents: 9000 },
  );

  return (
    <div className="space-y-4 p-4">
      <label className="flex min-h-12 cursor-pointer items-center justify-between gap-4">
        <span>
          <span className="block text-[17px] font-medium">Receber pedidos pelo link</span>
          <span className="block text-[14px] text-muted">Quem tem o link pede sozinho. A equipe confirma depois.</span>
        </span>
        <Switch checked={draft.enabled} onChange={(enabled) => onChange({ enabled })} />
      </label>

      {draft.enabled && (
        <>
          <LinkRow slug={savedSlug} changed={draft.slug !== savedSlug} />
          <TextField
            label="Endereço do link"
            prefix="/p/"
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={draft.slug}
            error={slugError}
            hint={draft.slug !== savedSlug && !slugError ? 'O link novo vale depois de salvar. O antigo para de funcionar.' : undefined}
            onChange={(event) => onChange({ slug: toSlug(event.target.value) })}
          />
          <TextField
            label="WhatsApp para receber pedidos"
            type="tel"
            inputMode="tel"
            autoComplete="off"
            placeholder="(00) 90000-0000"
            hint="Quem pede envia o pedido e o código para este número."
            value={draft.whatsAppPhone}
            onChange={(event) => onChange({ whatsAppPhone: event.target.value })}
          />
          <MessageTemplateField
            id="confirmation-template"
            label="Mensagem ao confirmar"
            template={template}
            variables={CONFIRMATION_VARIABLES}
            preview={preview}
            onChange={onTemplateChange}
          />
        </>
      )}
    </div>
  );
}

function LinkRow({ slug, changed }: { slug: string; changed: boolean }) {
  const [copied, setCopied] = useState(false);
  const url = selfOrderUrl(slug);

  async function copy() {
    await navigator.clipboard.writeText(url);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div className={`rounded-2xl bg-fill p-3 ${changed ? 'opacity-60' : ''}`}>
      <p className="px-1 text-[14px] text-muted">{changed ? 'Link atual' : 'Link para divulgar'}</p>
      <p className="truncate px-1 text-[16px] font-medium">{url.replace(/^https?:\/\//, '')}</p>
      <div className="mt-2 flex gap-2">
        <button
          type="button"
          onClick={() => void copy()}
          className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-surface text-[15px] font-semibold text-brand transition-transform active:scale-[0.97] dark:text-accent"
        >
          {copied ? <Check aria-hidden className="size-5" /> : <Copy aria-hidden className="size-5" />}
          <span aria-live="polite">{copied ? 'Copiado' : 'Copiar link'}</span>
        </button>
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-surface text-[15px] font-semibold text-brand transition-transform active:scale-[0.97] dark:text-accent"
        >
          <ExternalLink aria-hidden className="size-5" />
          Abrir
        </a>
      </div>
    </div>
  );
}

function Switch({ checked, onChange }: { checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <span className="relative inline-flex shrink-0">
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="peer absolute inset-0 size-full cursor-pointer appearance-none rounded-full"
      />
      <span
        aria-hidden
        className="h-[31px] w-[51px] rounded-full bg-fill-strong transition-colors duration-200 peer-checked:bg-success peer-focus-visible:ring-2 peer-focus-visible:ring-brand peer-focus-visible:ring-offset-2"
      />
      <span
        aria-hidden
        className="pointer-events-none absolute top-0.5 left-0.5 size-[27px] rounded-full bg-white shadow-sm transition-transform duration-200 ease-out peer-checked:translate-x-5"
      />
    </span>
  );
}
