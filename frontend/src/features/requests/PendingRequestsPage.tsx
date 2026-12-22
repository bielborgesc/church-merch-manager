import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, Inbox } from 'lucide-react';
import { pendingItems, pendingTotal, useCampaign, usePendingRequests } from '../../api/queries';
import type { Campaign, ConfirmedRequest } from '../../api/types';
import { useCurrentUser } from '../../auth/AuthContext';
import { can } from '../../auth/permissions';
import { PageHeader } from '../../components/layout/PageHeader';
import { Button } from '../../components/ui/Button';
import { EmptyState, ErrorState, LoadingRows } from '../../components/ui/States';
import { pluralize } from '../../lib/text';
import { ConfirmedCard, RequestCard } from './RequestCard';

/** "Para confirmar": orders made on the public page, waiting for the team (RN-41, RN-42). */
export function PendingRequestsPage() {
  const user = useCurrentUser();
  const campaign = useCampaign();
  const pending = usePendingRequests(can(user.role, 'requests:review'));
  // Confirmed here stay on screen, so the reply on WhatsApp is one tap away.
  const [confirmed, setConfirmed] = useState<ConfirmedRequest[]>([]);

  const back = (
    <Link to="/pedidos" className="flex min-h-11 items-center gap-0.5 rounded-xl pr-3 text-[17px] font-medium text-brand dark:text-accent">
      <ChevronLeft aria-hidden className="size-6" />
      Pedidos
    </Link>
  );
  const requests = pendingItems(pending.data);
  const count = pendingTotal(pending.data);

  return (
    <div className="mx-auto max-w-3xl px-4 lg:px-10">
      <PageHeader
        title="Para confirmar"
        leading={back}
        subtitle={pending.data ? (count === 0 ? 'Feitos pelo link da campanha' : `${pluralize(count, 'pedido', 'pedidos')} pelo link`) : ' '}
      />
      <div className="mt-5 space-y-4 pb-6">
        {confirmed.map((result) =>
          campaign.data ? <ConfirmedCard key={result.request.id} campaign={campaign.data} result={result} /> : null,
        )}
        {pending.isPending || campaign.isPending ? (
          <LoadingRows rows={3} label="Carregando pedidos para confirmar" />
        ) : pending.isError ? (
          <ErrorState error={pending.error} onRetry={() => void pending.refetch()} />
        ) : campaign.isError ? (
          <ErrorState error={campaign.error} onRetry={() => void campaign.refetch()} />
        ) : requests.length === 0 ? (
          confirmed.length === 0 && <QueueEmpty campaign={campaign.data} />
        ) : (
          <>
            {requests.map((request) => (
              <RequestCard
                key={request.id}
                campaign={campaign.data}
                request={request}
                onConfirmed={(result) => setConfirmed((current) => [result, ...current])}
              />
            ))}
            {pending.hasNextPage && (
              <div className="pt-2 text-center">
                <Button variant="secondary" loading={pending.isFetchingNextPage} onClick={() => void pending.fetchNextPage()}>
                  Carregar mais
                </Button>
                <p className="mt-2 text-[14px] text-muted" aria-live="polite">
                  Mostrando {requests.length} de {count}
                </p>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function QueueEmpty({ campaign }: { campaign: Campaign }) {
  const user = useCurrentUser();
  const off = !campaign.selfOrder.enabled;
  return (
    <EmptyState
      icon={<Inbox aria-hidden className="size-7" />}
      title="Nada para confirmar"
      description={off ? 'O pedido pelo link está desligado.' : 'Os pedidos feitos pelo link aparecem aqui.'}
      action={
        off && can(user.role, 'campaign:configure') ? (
          <Link to="/mais/campanha" className="text-[15px] font-semibold text-brand dark:text-accent">
            Ligar na configuração da campanha
          </Link>
        ) : undefined
      }
    />
  );
}
