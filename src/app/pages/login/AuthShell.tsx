import { CheckCircle2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate } from 'react-router-dom';
import { useSession } from '../../providers/SessionProvider';
import { LanguageSwitcher } from '../../../shared/components/LanguageSwitcher';
import { ThemeToggle } from '../../../shared/components/ThemeToggle';
import { BrandMark } from '../../../shared/components/BrandMark';

/** Shared two-panel layout for every pre-login screen: login, forgot password, accept invitation, set password. */
export function AuthShell({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const { user } = useSession();
  if (user) return <Navigate to={user.role.startsWith('supplier') ? '/supplier/dashboard' : '/admin/dashboard'} replace />;
  return <main className="auth-shell">
    <aside className="auth-aside">
      <a className="auth-brand" href="/login"><BrandMark size={34} tone="light" />{t('appName')}</a>
      <div className="auth-pitch"><h2>{t('authHeadline')}</h2><p>{t('authLead')}</p>
        <ul>{['authPoint1', 'authPoint2', 'authPoint3'].map((key) => <li key={key}><CheckCircle2 size={18} aria-hidden="true" />{t(key)}</li>)}</ul></div>
      <p className="auth-aside-foot">{t('prototype')}</p>
    </aside>
    <section className="auth-main">
      <div className="auth-toolbar"><ThemeToggle /><LanguageSwitcher /></div>
      {children}
    </section>
  </main>;
}
