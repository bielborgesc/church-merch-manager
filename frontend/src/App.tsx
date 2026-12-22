import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { ApiError } from './api/client';
import { useAuth } from './auth/AuthContext';
import { AuthProvider } from './auth/AuthProvider';
import { can, DESTINATIONS_BY_ROLE, type Destination, type Permission } from './auth/permissions';
import type { Role } from './api/types';
import { AppShell } from './components/layout/AppShell';
import { DESTINATION_ENTRIES } from './components/layout/destinations';
import { ToastProvider } from './components/ui/Toast';
import { LoginPage } from './features/auth/LoginPage';
import { CollectionPage } from './features/collection/CollectionPage';
import { DeliveryPage } from './features/delivery/DeliveryPage';
import { CampaignSettingsPage } from './features/more/CampaignSettingsPage';
import { MorePage } from './features/more/MorePage';
import { UsersPage } from './features/users/UsersPage';
import { NewOrderPage } from './features/orders/NewOrderPage';
import { OrderDetailPage } from './features/orders/OrderDetailPage';
import { OrdersPage } from './features/orders/OrdersPage';
import { PendingRequestsPage } from './features/requests/PendingRequestsPage';
import { SelfOrderPage } from './features/self-order/SelfOrderPage';
import { SummaryPage } from './features/summary/SummaryPage';
import { SplashScreen } from './components/layout/SplashScreen';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: true,
      // Errors the person must act on (permission, not found) are not retried.
      retry: (failureCount, error) => !(error instanceof ApiError && error.status >= 400 && error.status < 500) && failureCount < 1,
      retryDelay: 800,
    },
  },
});

/** The public order page lives outside the login: no session check, no app shell. */
const isPublicPage = window.location.pathname.startsWith('/p/');

export function App() {
  if (isPublicPage) {
    return (
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <Routes>
            <Route path="/p/:slug" element={<SelfOrderPage />} />
          </Routes>
        </BrowserRouter>
      </QueryClientProvider>
    );
  }

  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <ScrollToTopOnNavigate />
            <AppRoutes />
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </QueryClientProvider>
  );
}

function AppRoutes() {
  const { state } = useAuth();

  if (state.status === 'checking') return <SplashScreen />;

  if (state.status === 'signedOut') {
    return (
      <Routes>
        <Route path="/entrar" element={<LoginPage />} />
        <Route path="*" element={<Navigate to="/entrar" replace />} />
      </Routes>
    );
  }

  const role = state.user.role;
  const home = DESTINATION_ENTRIES[DESTINATIONS_BY_ROLE[role][0]].path;
  // Screens a role cannot use redirect home before they open (the backend refuses the calls anyway).
  const only = (allowed: boolean, element: ReactNode) => (allowed ? element : <Navigate to={home} replace />);
  const has = (permission: Permission) => can(role, permission);
  const reaches = (destination: Destination) => canReach(role, destination);

  return (
    <Routes>
      <Route path="/pedidos/novo" element={only(has('orders:create'), <NewOrderPage />)} />
      <Route element={<AppShell />}>
        <Route path="/pedidos" element={<OrdersPage />} />
        <Route path="/pedidos/para-confirmar" element={only(has('requests:review'), <PendingRequestsPage />)} />
        <Route path="/pedidos/:orderId" element={<OrderDetailPage />} />
        <Route path="/cobrar" element={only(reaches('collection'), <CollectionPage />)} />
        <Route path="/entregar" element={only(reaches('delivery'), <DeliveryPage />)} />
        <Route path="/resumo" element={<SummaryPage />} />
        <Route path="/mais" element={<MorePage />} />
        <Route path="/mais/campanha" element={only(has('campaign:configure'), <CampaignSettingsPage />)} />
        <Route path="/mais/usuarios" element={only(has('users:manage'), <UsersPage />)} />
      </Route>
      <Route path="*" element={<Navigate to={home} replace />} />
    </Routes>
  );
}

function canReach(role: Role, destination: Destination): boolean {
  return DESTINATIONS_BY_ROLE[role].includes(destination);
}

/** Each screen opens at its top, like a native push. */
function ScrollToTopOnNavigate() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}
