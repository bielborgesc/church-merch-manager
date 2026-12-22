import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { onSessionExpired, refreshSession, setAccessToken } from '../api/client';
import { authApi } from '../api/endpoints';
import { clearAllDrafts } from '../lib/drafts';
import { AuthContext, type AuthState } from './AuthContext';
import { announceSignOut, onSignOutElsewhere } from './sessionChannel';

/**
 * Only says "someone signed in on this browser": no token, no user data.
 * Without it there is no refresh cookie to try, so the app skips the call.
 */
const SIGNED_IN_MARKER = 'merchly-signed-in';

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [state, setState] = useState<AuthState>(() =>
    localStorage.getItem(SIGNED_IN_MARKER) ? { status: 'checking', user: null } : { status: 'signedOut', user: null },
  );

  const clearSession = useCallback(() => {
    localStorage.removeItem(SIGNED_IN_MARKER);
    setAccessToken(null);
    clearAllDrafts();
    queryClient.clear();
    setState({ status: 'signedOut', user: null });
  }, [queryClient]);

  useEffect(() => {
    onSessionExpired(clearSession);
    if (!localStorage.getItem(SIGNED_IN_MARKER)) return;
    refreshSession()
      .then((session) => setState({ status: 'signedIn', user: session.user }))
      .catch(clearSession);
  }, [clearSession]);

  const signIn = useCallback(async (email: string, password: string) => {
    const session = await authApi.login(email, password);
    setAccessToken(session.accessToken);
    localStorage.setItem(SIGNED_IN_MARKER, '1');
    setState({ status: 'signedIn', user: session.user });
  }, []);

  // Signing out in one tab signs out the others; the server already revoked the session.
  useEffect(() => onSignOutElsewhere(clearSession), [clearSession]);

  const signOut = useCallback(async () => {
    await authApi.logout().catch(() => undefined);
    clearSession();
    announceSignOut();
  }, [clearSession]);

  const value = useMemo(() => ({ state, signIn, signOut }), [state, signIn, signOut]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
