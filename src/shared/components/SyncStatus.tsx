import { AlertTriangle, Check, Loader2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SYNC_STATUS_EVENT, type SyncStatus as Status } from '../services/remote-records';

/** Shows whether changes are being saved to the server, and why one failed. */
export function SyncStatus() {
  const { t } = useTranslation();
  const [status, setStatus] = useState<Status | null>(null);
  useEffect(() => {
    let timer: number | undefined;
    const onStatus = (event: Event) => {
      const next = (event as CustomEvent<Status>).detail;
      window.clearTimeout(timer);
      setStatus(next);
      if (next.state === 'saved') timer = window.setTimeout(() => setStatus(null), 2500);
    };
    window.addEventListener(SYNC_STATUS_EVENT, onStatus);
    return () => { window.removeEventListener(SYNC_STATUS_EVENT, onStatus); window.clearTimeout(timer); };
  }, []);
  if (!status) return null;
  if (status.state === 'error') {
    return <span className="sync-status sync-status-error" role="alert">
      <AlertTriangle size={14} /><span><strong>{t('syncFailed')}</strong> {status.message}</span>
      <button type="button" className="icon-button" onClick={() => setStatus(null)} aria-label={t('syncDismiss')}><X size={14} /></button>
    </span>;
  }
  return <span className="sync-status" role="status" aria-live="polite">
    {status.state === 'saving' ? <><Loader2 size={14} className="spin" />{t('syncSaving')}</> : <><Check size={14} />{t('syncSaved')}</>}
  </span>;
}
