import { NavLink, Outlet } from 'react-router-dom';
import { useCurrentUser } from '../../auth/AuthContext';
import { can, DESTINATIONS_BY_ROLE, ROLE_LABEL } from '../../auth/permissions';
import { apiFileUrl } from '../../api/client';
import { useCampaign, usePendingRequests, pendingTotal } from '../../api/queries';
import { APP_CONFIG } from '../../config/app';
import { DESTINATION_ENTRIES, MORE_ENTRY, type NavEntry } from './destinations';

function useNavEntries(): NavEntry[] {
  const user = useCurrentUser();
  return [...DESTINATIONS_BY_ROLE[user.role].map((destination) => DESTINATION_ENTRIES[destination]), MORE_ENTRY];
}

/** Public orders waiting for confirmation, shown as a badge on "Pedidos" (RN-41). */
function usePendingBadge(entry: NavEntry): number {
  const user = useCurrentUser();
  const allowed = can(user.role, 'requests:review');
  const pending = usePendingRequests(allowed);
  return entry.path === '/pedidos' ? pendingTotal(pending.data) : 0;
}

function NavBadge({ entry, className }: { entry: NavEntry; className: string }) {
  const count = usePendingBadge(entry);
  if (count === 0) return null;
  return (
    <span className={`grid h-5 min-w-5 place-items-center rounded-full bg-danger px-1.5 text-[12px] leading-none font-bold text-white tabular ${className}`}>
      {count > 99 ? '99+' : count}
      <span className="sr-only"> para confirmar</span>
    </span>
  );
}

/** Phones: content + bottom tab bar. Desktop (≥1024px): sidebar + wider content. */
export function AppShell() {
  return (
    <div className="lg:flex">
      <Sidebar />
      <main className="min-w-0 flex-1 pb-[calc(84px+env(safe-area-inset-bottom,0px))] lg:pb-10">
        <Outlet />
      </main>
      <TabBar />
    </div>
  );
}

function TabBar() {
  const entries = useNavEntries();
  return (
    <nav
      aria-label="Principal"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-bar pb-safe backdrop-blur-xl backdrop-saturate-150 lg:hidden"
    >
      <ul className="mx-auto flex max-w-lg">
        {entries.map((entry) => (
          <li key={entry.path} className="flex-1">
            <NavLink
              to={entry.path}
              className={({ isActive }) =>
                `flex min-h-[60px] flex-col items-center justify-center gap-1 pt-1.5 text-[12px] font-semibold transition-colors ${
                  isActive ? 'text-brand dark:text-accent' : 'text-muted'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <span className="relative">
                    <entry.icon aria-hidden className="size-[26px]" strokeWidth={isActive ? 2.4 : 1.8} />
                    <NavBadge entry={entry} className="absolute -top-1.5 left-4" />
                  </span>
                  {entry.label}
                </>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function Sidebar() {
  const entries = useNavEntries();
  const user = useCurrentUser();
  const campaign = useCampaign();

  return (
    <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r border-line bg-surface px-3 py-6 lg:flex">
      <div className="flex items-center gap-3 px-3">
        <img
          src={campaign.data?.branding.logoUrl ? apiFileUrl(campaign.data.branding.logoUrl) : APP_CONFIG.appIconUrl}
          alt=""
          className="size-10 shrink-0 rounded-xl bg-fill object-contain"
        />
        <div className="min-w-0">
          <p className="line-clamp-2 font-display text-[20px] leading-[1.05] font-bold break-words">
            {campaign.data?.branding.organizationName || APP_CONFIG.name}
          </p>
          <p className="mt-1 truncate text-[13px] text-muted">{campaign.data?.name ?? APP_CONFIG.tagline}</p>
        </div>
      </div>
      <nav aria-label="Principal" className="mt-8 flex-1">
        <ul className="space-y-1">
          {entries.map((entry) => (
            <li key={entry.path}>
              <NavLink
                to={entry.path}
                className={({ isActive }) =>
                  `flex min-h-11 items-center gap-3 rounded-xl px-3 text-[15px] font-semibold transition-colors ${
                    isActive ? 'bg-brand-soft text-brand dark:text-ink' : 'text-ink hover:bg-fill'
                  }`
                }
              >
                <entry.icon aria-hidden className="size-5" />
                <span className="flex-1">{entry.label}</span>
                <NavBadge entry={entry} className="" />
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      <div className="rounded-xl px-3 py-2">
        <p className="truncate text-[15px] font-semibold">{user.name}</p>
        <p className="text-[13px] text-muted">{ROLE_LABEL[user.role]}</p>
      </div>
    </aside>
  );
}
