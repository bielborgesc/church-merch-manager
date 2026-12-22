import { Link } from 'react-router-dom';
import { ChevronRight, LogOut, Settings2, Smartphone, UsersRound } from 'lucide-react';
import { useAuth, useCurrentUser } from '../../auth/AuthContext';
import { can, ROLE_LABEL } from '../../auth/permissions';
import { PageHeader } from '../../components/layout/PageHeader';
import { Section } from '../../components/ui/Section';
import { APP_CONFIG } from '../../config/app';

export function MorePage() {
  const user = useCurrentUser();
  const { signOut } = useAuth();

  return (
    <div className="mx-auto max-w-2xl space-y-7 px-4 lg:px-10">
      <PageHeader title="Mais" />

      <div className="flex items-center gap-4 rounded-2xl bg-surface p-4">
        <span aria-hidden className="grid size-14 shrink-0 place-items-center rounded-full bg-brand-soft font-display text-[24px] font-bold text-brand dark:text-ink">
          {user.name.slice(0, 1)}
        </span>
        <span className="min-w-0">
          <span className="block truncate text-[19px] font-semibold">{user.name}</span>
          <span className="block text-[15px] text-muted">
            {ROLE_LABEL[user.role]} · {user.email}
          </span>
        </span>
      </div>

      {can(user.role, 'campaign:configure') && (
        <Section title="Administração">
          <ul>
            <li>
              <Link
                to="/mais/campanha"
                className="flex min-h-14 items-center gap-3 px-4 text-[17px] transition-colors hover:bg-fill/60 active:bg-fill"
              >
                <Settings2 aria-hidden className="size-5 text-muted" />
                <span className="flex-1">
                  Configurar campanha
                  <span className="block text-[14px] text-muted">Marca, Pix, modelos e lotes</span>
                </span>
                <ChevronRight aria-hidden className="size-5 text-muted/70" />
              </Link>
            </li>
            {can(user.role, 'users:manage') && (
              <li className="border-t border-line">
                <Link
                  to="/mais/usuarios"
                  className="flex min-h-14 items-center gap-3 px-4 text-[17px] transition-colors hover:bg-fill/60 active:bg-fill"
                >
                  <UsersRound aria-hidden className="size-5 text-muted" />
                  <span className="flex-1">
                    Usuários
                    <span className="block text-[14px] text-muted">Quem entra no app e o que pode fazer</span>
                  </span>
                  <ChevronRight aria-hidden className="size-5 text-muted/70" />
                </Link>
              </li>
            )}
          </ul>
        </Section>
      )}

      <Section title="Aplicativo">
        <p className="flex items-start gap-3 px-4 py-4 text-[15px] text-muted">
          <Smartphone aria-hidden className="mt-0.5 size-5 shrink-0" />
          Para abrir o {APP_CONFIG.name} como aplicativo, use “Adicionar à tela de início” no menu do navegador.
        </p>
      </Section>

      <button
        type="button"
        onClick={() => void signOut()}
        className="flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-surface text-[17px] font-semibold text-danger transition-colors active:bg-danger-soft"
      >
        <LogOut aria-hidden className="size-5" />
        Sair
      </button>
    </div>
  );
}
