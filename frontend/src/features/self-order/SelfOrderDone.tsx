import { useState } from 'react';
import { Check, CircleCheck, Copy, MessageCircle } from 'lucide-react';
import type { PublicCampaign, SelfOrderReceipt } from '../../api/types';
import { Button } from '../../components/ui/Button';
import { colorOf, itemLabel } from '../../lib/catalog';
import { buildSelfOrderMessage, whatsAppLink } from '../../lib/messages';
import { formatMoney } from '../../lib/money';
import { firstName } from '../../lib/text';

interface SelfOrderDoneProps {
  campaign: PublicCampaign;
  receipt: SelfOrderReceipt;
  onNewOrder: () => void;
}

/** After sending: the code, the WhatsApp step and how to pay (RN-36). */
export function SelfOrderDone({ campaign, receipt, onNewOrder }: SelfOrderDoneProps) {
  const whatsApp = campaign.whatsAppPhone ? whatsAppLink(campaign.whatsAppPhone, buildSelfOrderMessage(campaign, receipt)) : null;

  return (
    <div className="mx-auto max-w-md px-4 pt-safe pb-[calc(32px+env(safe-area-inset-bottom,0px))]">
      <header className="flex flex-col items-center pt-10 text-center">
        <span className="grid size-16 place-items-center rounded-full bg-success-soft text-success motion-safe:animate-[item-in_320ms_var(--ease-out-ios)]">
          <CircleCheck aria-hidden className="size-9" />
        </span>
        <h1 className="mt-4 font-display text-[34px] leading-[1.05] font-bold">Pedido enviado, {firstName(receipt.name)}!</h1>
        <p className="mt-2 text-[16px] text-muted text-pretty">
          {whatsApp
            ? 'Falta um passo: mande o pedido no WhatsApp para a equipe confirmar.'
            : 'A equipe vai confirmar com você pelo WhatsApp.'}
        </p>
      </header>

      <div className="mt-6 rounded-3xl bg-surface p-5 text-center">
        <p className="text-[14px] font-medium text-muted">Código do pedido</p>
        <p className="mt-1 font-mono text-[40px] leading-none font-bold tracking-[0.12em]" aria-label={receipt.code.split('').join(' ')}>
          {receipt.code}
        </p>
      </div>
      {whatsApp && (
        <a
          href={whatsApp}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-3 inline-flex min-h-13 w-full items-center justify-center gap-2 rounded-2xl bg-success px-4 text-[16px] font-semibold text-white transition-transform active:scale-[0.97]"
        >
          <MessageCircle aria-hidden className="size-5" />
          Enviar meu pedido no WhatsApp
        </a>
      )}

      <section aria-labelledby="pay" className="mt-4 rounded-3xl bg-surface p-5">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="pay" className="text-[17px] font-semibold">
            Total
          </h2>
          <p className="font-display text-[28px] leading-none font-bold tabular">{formatMoney(receipt.totalCents)}</p>
        </div>
        {campaign.pix ? (
          <div className="mt-4 border-t border-line pt-4">
            <p className="text-[15px] text-muted">Pague por Pix e mande o comprovante no WhatsApp.</p>
            <CopyRow label="Chave Pix" value={campaign.pix.key} />
            <p className="mt-2 text-[15px]">
              <span className="text-muted">Em nome de </span>
              <span className="font-semibold">{campaign.pix.holder}</span>
              {campaign.pix.bank && <span className="text-muted"> · {campaign.pix.bank}</span>}
            </p>
          </div>
        ) : (
          <p className="mt-3 text-[15px] text-muted">A equipe passa a forma de pagamento quando confirmar.</p>
        )}
      </section>

      <section aria-labelledby="items-sent" className="mt-4 rounded-3xl bg-surface p-5">
        <h2 id="items-sent" className="text-[17px] font-semibold">
          Peças
        </h2>
        <ul className="mt-2 space-y-2">
          {receipt.items.map((item, index) => (
            <li key={index} className="flex items-center gap-2.5 text-[15px]">
              <span
                aria-hidden
                className="size-4 shrink-0 rounded-full ring-1 ring-black/10 ring-inset"
                style={{ backgroundColor: colorOf(campaign, item.colorId)?.hex }}
              />
              <span className="min-w-0 flex-1">
                {itemLabel(campaign, item)}
                {item.forWhom && <span className="text-muted"> · para {item.forWhom}</span>}
              </span>
              <span className="tabular">{formatMoney(item.amountCents)}</span>
            </li>
          ))}
        </ul>
      </section>

      <p className="mt-6 text-center text-[14px] text-muted text-pretty">
        O pedido fica aguardando confirmação da equipe. Guarde o código.
      </p>
      <Button variant="ghost" fullWidth className="mt-2" onClick={onNewOrder}>
        Fazer outro pedido
      </Button>
    </div>
  );
}

function CopyRow({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    await navigator.clipboard.writeText(value);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div className="mt-3 flex items-center gap-2 rounded-2xl bg-fill p-1.5 pl-4">
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] text-muted">{label}</span>
        <span className="block truncate text-[16px] font-semibold">{value}</span>
      </span>
      <button
        type="button"
        onClick={() => void copy()}
        className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl bg-surface px-3 text-[15px] font-semibold text-brand transition-transform active:scale-[0.97] dark:text-accent"
      >
        {copied ? <Check aria-hidden className="size-5" /> : <Copy aria-hidden className="size-5" />}
        <span aria-live="polite">{copied ? 'Copiado' : 'Copiar'}</span>
      </button>
    </div>
  );
}
