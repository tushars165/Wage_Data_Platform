import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { clearSession, readSession, removeLegacyApiToken, writeSession } from '../../storage/local-storage';
import { UNAUTHORIZED_EVENT, getApiClient, isApiError } from '../../shared/api';
import type { User } from '../../shared/types';
import { getUsers } from '../../shared/utils/demo-data';
import { ensureRecordsLoaded, recordsReady } from '../../shared/services/records';
import { clearRemoteRecords, hasPendingWrites, loadRemoteRecords, remoteLoadedAt } from '../../shared/services/remote-records';
import { PageLoader } from '../../shared/components/Loaders';

interface SessionContextValue { user: User | null; login: (userId: string) => void; logout: () => void; }
const SessionContext = createContext<SessionContextValue | null>(null);

/** Data is reloaded this often while the page is visible (and on focus once this much time has passed), to pick up other people's changes. */
const REFRESH_AFTER_MS = 30_000;

export function SessionProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const [userId, setUserId] = useState(() => { removeLegacyApiToken(); return readSession()?.userId ?? null; });
  const [ready, setReady] = useState(recordsReady);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [recordRevision, setRecordRevision] = useState(0);

  const signOutLocally = useCallback(() => { clearSession(); clearRemoteRecords(); setReady(recordsReady()); setUserId(null); }, []);

  useEffect(() => {
    const update = () => { setRecordRevision((revision) => revision + 1); setReady(recordsReady()); };
    window.addEventListener('wage-platform:records-changed', update);
    window.addEventListener('storage', update);
    return () => { window.removeEventListener('wage-platform:records-changed', update); window.removeEventListener('storage', update); };
  }, []);

  // The API rejected the token (expired or revoked): drop the local session too.
  useEffect(() => {
    window.addEventListener(UNAUTHORIZED_EVENT, signOutLocally);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, signOutLocally);
  }, [signOutLocally]);

  // After a reload, ask the server who is signed in (the session cookie decides, not this browser's storage),
  // then load the records.
  const load = useCallback(() => {
    setLoadError(null);
    getApiClient().me().then((me) => { if (me.id !== readSession()?.userId) { writeSession({ userId: me.id }); setUserId(me.id); } })
      .then(ensureRecordsLoaded).then(() => setReady(true), (error: unknown) => {
      if (isApiError(error) && error.code === 'unauthorized') return; // UNAUTHORIZED_EVENT signs out
      setLoadError(isApiError(error) ? error.message : String(error));
    });
  }, []);
  useEffect(() => { if (userId && !ready) load(); }, [userId, ready, load]);

  // Pick up changes made by other people: when the tab is shown again or the window gets focus, and every
  // REFRESH_AFTER_MS while the page is visible (so two windows side by side stay in step). Skipped while this
  // browser still has changes on their way to the server, so nothing unsaved is replaced.
  useEffect(() => {
    if (!userId) return undefined;
    const refresh = () => {
      if (document.visibilityState !== 'visible' || hasPendingWrites() || Date.now() - remoteLoadedAt() < REFRESH_AFTER_MS) return;
      void loadRemoteRecords().catch(() => undefined);
    };
    const timer = window.setInterval(refresh, REFRESH_AFTER_MS);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', refresh); window.removeEventListener('focus', refresh); };
  }, [userId]);

  // Warn before leaving while changes are still being sent.
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => { if (hasPendingWrites()) event.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);

  const value = useMemo<SessionContextValue>(() => ({
    user: ready ? getUsers().find((user) => user.id === userId && user.active !== false) ?? null : null,
    login: (id) => {
      const user = getUsers().find((candidate) => candidate.id === id && candidate.active !== false);
      if (!user) return;
      setUserId(id);
      writeSession({ userId: id });
      // The server records the sign-in in the activity log (POST /auth/login).
    },
    logout: () => {
      // Best effort: the local sign-out happens even if the server cannot be reached.
      void getApiClient().logout().catch(() => undefined);
      signOutLocally();
    },
    // recordRevision: recompute the user when records change.
  }), [userId, ready, recordRevision, signOutLocally]);

  // Signed in, but the data is not here yet: show a loader (or a retry) instead of pages with empty data.
  if (userId && !ready) {
    if (loadError) {
      return <main className="not-found" role="alert">
        <h1>{t('dataLoadFailed')}</h1>
        <p>{loadError}</p>
        <div style={{ display: 'flex', gap: 12, justifyContent: 'center' }}>
          <button type="button" className="primary-button" onClick={load}>{t('retry')}</button>
          <button type="button" className="secondary-button" onClick={() => { void getApiClient().logout().catch(() => undefined); signOutLocally(); }}>{t('logout')}</button>
        </div>
      </main>;
    }
    return <div style={{ padding: 32 }}><PageLoader /></div>;
  }
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}
export function useSession(): SessionContextValue {
  const context = useContext(SessionContext);
  if (!context) throw new Error('useSession must be used inside SessionProvider');
  return context;
}
