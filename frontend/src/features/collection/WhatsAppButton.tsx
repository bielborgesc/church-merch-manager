import { MessageCircle } from 'lucide-react';
import type { Campaign, OrderSummary } from '../../api/types';
import { renderChargeMessage, whatsAppLink } from '../../lib/messages';

interface WhatsAppButtonProps {
  order: OrderSummary;
  campaign: Campaign;
  /** "icon" for list rows, "full" for sheets. */
  variant?: 'icon' | 'full';
}

/** Opens WhatsApp with the campaign's charge message filled in (RN-20). Nothing is sent by the app. */
export function WhatsAppButton({ order, campaign, variant = 'full' }: WhatsAppButtonProps) {
  const phone = order.person.phone;
  const label = phone ? `Cobrar ${order.person.name} pelo WhatsApp` : `${order.person.name} não tem telefone cadastrado`;

  if (!phone) {
    return variant === 'icon' ? (
      <span
        aria-label={label}
        title="Sem telefone"
        className="grid size-11 place-items-center rounded-full bg-fill text-muted/50"
      >
        <MessageCircle aria-hidden className="size-5" />
      </span>
    ) : (
      <p className="rounded-xl bg-fill px-4 py-3 text-center text-[15px] text-muted">Sem telefone cadastrado para o WhatsApp.</p>
    );
  }

  const href = whatsAppLink(phone, renderChargeMessage(campaign, order.person.name, order.totals.dueCents));

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={label}
      className={
        variant === 'icon'
          ? 'grid size-11 place-items-center rounded-full bg-success-soft text-success transition-transform active:scale-[0.94]'
          : 'inline-flex min-h-13 w-full items-center justify-center gap-2.5 rounded-2xl bg-success-soft px-5 text-[17px] font-semibold text-success transition-transform active:scale-[0.97]'
      }
    >
      <MessageCircle aria-hidden className="size-5" />
      {variant === 'full' && 'Cobrar pelo WhatsApp'}
    </a>
  );
}
