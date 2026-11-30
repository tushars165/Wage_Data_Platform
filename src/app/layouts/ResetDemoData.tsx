import { RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { resetDemoData } from '../../storage/demo-reset';

/** Two-step "Reset demo data" control for the sidebar: restores the sample records, drafts and uploads. */
export function ResetDemoData() {
  const { t } = useTranslation();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const run = async () => {
    setBusy(true); setFailed(false);
    try { await resetDemoData(); window.location.reload(); } catch { setBusy(false); setFailed(true); }
  };
  if (!confirming) return <button type="button" className="reset-demo" onClick={() => setConfirming(true)}><RotateCcw size={14} />{t('resetDemo')}</button>;
  return <div className="reset-demo-confirm" role="alertdialog" aria-label={t('resetDemo')}>
    <p>{t('resetDemoConfirm')}</p>
    {failed && <p role="alert" style={{ color: 'var(--danger)' }}>{t('resetFailed')}</p>}
    <div><button type="button" onClick={() => setConfirming(false)} disabled={busy}>{t('cancel')}</button><button type="button" className="danger" onClick={() => void run()} disabled={busy}>{busy ? t('loading') : t('resetDemoYes')}</button></div>
  </div>;
}
