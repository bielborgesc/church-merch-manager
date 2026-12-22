import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Plus, UsersRound } from 'lucide-react';
import { useUsers } from '../../api/queries';
import type { ManagedUser } from '../../api/types';
import { useCurrentUser } from '../../auth/AuthContext';
import { ROLE_LABEL } from '../../auth/permissions';
import { PageHeader } from '../../components/layout/PageHeader';
import { Button } from '../../components/ui/Button';
import { Section } from '../../components/ui/Section';
import { EmptyState, ErrorState, LoadingRows } from '../../components/ui/States';
import { pluralize } from '../../lib/text';
import { EditUserSheet, NewUserSheet, PasswordSheet, type RevealedPassword } from './UserSheets';

/** "Usuários": who can open the app and with which role. Admin only. */
export function UsersPage() {
  const users = useUsers();
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<ManagedUser | null>(null);
  const [revealed, setRevealed] = useState<RevealedPassword | null>(null);

  const sorted = [...(users.data ?? [])].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  const active = sorted.filter((user) => user.active);
  const inactive = sorted.filter((user) => !user.active);

  const back = (
    <Link to="/mais" className="flex min-h-11 items-center gap-0.5 rounded-xl pr-3 text-[17px] font-medium text-brand dark:text-accent">
      <ChevronLeft aria-hidden className="size-6" />
      Mais
    </Link>
  );

  return (
    <div className="mx-auto max-w-3xl px-4 lg:px-10">
      <PageHeader
        title="Usuários"
        leading={back}
        subtitle={users.data ? `${pluralize(active.length, 'pessoa com acesso', 'pessoas com acesso')}` : ' '}
        trailing={
          <Button icon={<Plus aria-hidden className="size-5" />} onClick={() => setCreating(true)}>
            Novo
          </Button>
        }
      />

      <div className="mt-6 space-y-7 pb-8">
        {users.isPending ? (
          <LoadingRows rows={4} label="Carregando usuários" />
        ) : users.isError ? (
          <ErrorState error={users.error} onRetry={() => void users.refetch()} />
        ) : sorted.length === 0 ? (
          <EmptyState icon={<UsersRound aria-hidden className="size-7" />} title="Nenhum usuário" description="Crie o acesso de quem ajuda na campanha." />
        ) : (
          <>
            <UserList users={active} onOpen={setEditing} />
            {inactive.length > 0 && <UserList title="Sem acesso" users={inactive} onOpen={setEditing} />}
          </>
        )}
      </div>

      <NewUserSheet
        open={creating}
        onClose={() => setCreating(false)}
        onCreated={(result) => {
          setCreating(false);
          setRevealed(result);
        }}
      />
      <EditUserSheet
        user={editing}
        onClose={() => setEditing(null)}
        onPasswordChanged={(result) => {
          setEditing(null);
          setRevealed(result);
        }}
      />
      <PasswordSheet revealed={revealed} onClose={() => setRevealed(null)} />
    </div>
  );
}

function UserList({ title, users, onOpen }: { title?: string; users: ManagedUser[]; onOpen: (user: ManagedUser) => void }) {
  const me = useCurrentUser();
  return (
    <Section title={title}>
      <ul>
        {users.map((user) => (
          <li key={user.id} className="border-b border-line last:border-0">
            <button
              type="button"
              onClick={() => onOpen(user)}
              className="flex min-h-16 w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-fill/60 active:bg-fill"
            >
              <span
                aria-hidden
                className={`grid size-10 shrink-0 place-items-center rounded-full font-display text-[17px] font-bold ${user.active ? 'bg-brand-soft text-brand dark:text-ink' : 'bg-fill text-muted'}`}
              >
                {user.name.slice(0, 1)}
              </span>
              <span className="min-w-0 flex-1 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] lg:items-center lg:gap-4">
                <span className={`block truncate text-[17px] font-semibold ${user.active ? '' : 'text-muted'}`}>
                  {user.name}
                  {user.id === me.id && <span className="font-normal text-muted"> (você)</span>}
                </span>
                <span className="block truncate text-[14px] text-muted lg:text-[15px]">
                  <span className="lg:hidden">{ROLE_LABEL[user.role]} · </span>
                  {user.email}
                </span>
              </span>
              <span className="hidden w-36 shrink-0 text-[15px] text-muted lg:block">{ROLE_LABEL[user.role]}</span>
              <ChevronRight aria-hidden className="size-5 shrink-0 text-muted/70" />
            </button>
          </li>
        ))}
      </ul>
    </Section>
  );
}
