import { useState, type ReactNode } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CalendarX2, LinkIcon, PauseCircle } from 'lucide-react';
import { ApiError, apiFileUrl } from '../../api/client';
import { publicApi } from '../../api/endpoints';
import type { PublicCampaign, SelfOrderReceipt } from '../../api/types';
import { ErrorState } from '../../components/ui/States';
import { APP_CONFIG } from '../../config/app';
import { SelfOrderDone } from './SelfOrderDone';
import { SelfOrderForm } from './SelfOrderForm';

/** Public page where anyone with the link orders by themselves (RN-36). */
export function SelfOrderPage() {
  const { slug = '' } = useParams();
  const campaign = useQuery({ queryKey: ['public-campaign', slug], queryFn: () => publicApi.campaign(slug) });
  const [receipt, setReceipt] = useState<SelfOrderReceipt | null>(null);

  if (campaign.isPending) return <div role="status" aria-label="Carregando" className="min-h-dvh" />;

  if (campaign.isError) {
    if (campaign.error instanceof ApiError && campaign.error.status === 404) {
      return (
        <Notice
          icon={<LinkIcon aria-hidden className="size-7" />}
          title="Link não encontrado"
          text="Confira se o endereço está completo ou peça o link de novo a quem enviou."
        />
      );
    }
    return (
      <main className="min-h-dvh pt-safe">
        <ErrorState error={campaign.error} onRetry={() => void campaign.refetch()} />
      </main>
    );
  }

  const data = campaign.data;
  if (data.status !== 'open' || !data.batch) return <ClosedNotice campaign={data} />;

  return (
    <main className="min-h-dvh">
      {receipt ? (
        <SelfOrderDone campaign={data} receipt={receipt} onNewOrder={() => setReceipt(null)} />
      ) : (
        <SelfOrderForm campaign={data} batch={data.batch} onSent={setReceipt} />
      )}
    </main>
  );
}

export function BrandHeader({ campaign, compact = false }: { campaign: PublicCampaign; compact?: boolean }) {
  const logo = campaign.branding.logoUrl ? apiFileUrl(campaign.branding.logoUrl) : APP_CONFIG.appIconUrl;
  return (
    <header className={`flex flex-col items-center text-center ${compact ? 'pt-6' : 'pt-10'}`}>
      <img src={logo} alt="" className="size-16 rounded-2xl bg-surface object-contain shadow-raised" />
      <p className="mt-4 text-[15px] font-medium text-muted">{campaign.branding.organizationName}</p>
      <h1 className="mt-0.5 font-display text-[34px] leading-[1.05] font-bold tracking-[-0.01em] text-balance">{campaign.name}</h1>
    </header>
  );
}

function ClosedNotice({ campaign }: { campaign: PublicCampaign }) {
  const off = campaign.status === 'disabled';
  return (
    <main className="mx-auto min-h-dvh max-w-md px-6 pt-safe">
      <BrandHeader campaign={campaign} />
      <div className="mt-10 flex flex-col items-center rounded-3xl bg-surface px-6 py-8 text-center">
        <span className="grid size-14 place-items-center rounded-2xl bg-fill text-muted">
          {off ? <PauseCircle aria-hidden className="size-7" /> : <CalendarX2 aria-hidden className="size-7" />}
        </span>
        <p className="mt-4 font-display text-[24px] leading-tight font-bold text-balance">
          {off ? 'Os pedidos pelo link estão pausados' : 'Nenhum lote aberto agora'}
        </p>
        <p className="mt-2 text-[16px] text-muted text-pretty">
          {off
            ? 'Fale com a equipe para fazer seu pedido.'
            : 'O próximo lote ainda não começou. Volte mais tarde ou fale com a equipe.'}
        </p>
      </div>
    </main>
  );
}

function Notice({ icon, title, text }: { icon: ReactNode; title: string; text: string }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center px-6 text-center">
      <span className="grid size-14 place-items-center rounded-2xl bg-fill text-muted">{icon}</span>
      <p className="mt-4 font-display text-[26px] font-bold">{title}</p>
      <p className="mt-2 text-[16px] text-muted text-pretty">{text}</p>
    </main>
  );
}
