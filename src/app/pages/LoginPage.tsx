import { useTranslation } from 'react-i18next';
import { AuthShell } from './login/AuthShell';
import { LoginForm } from './login/LoginForm';
import { useLoginForm } from './login/use-login-form';

export function LoginPage() {
  const { t } = useTranslation();
  const controller = useLoginForm();
  return <AuthShell><div className="auth-card">
    <h1>{t('authWelcomeBack')}</h1><p className="auth-sub">{t('loginSubtitle')}</p>
    <LoginForm controller={controller} />
    <p className="auth-noaccount">{t('authNoAccount')}</p>
  </div></AuthShell>;
}
