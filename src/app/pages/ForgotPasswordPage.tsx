import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, ArrowLeft, ArrowRight, KeyRound, Loader2, Mail, MailCheck } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { AuthShell } from './login/AuthShell';
import { emailSchema, type EmailValues } from './login/password-schema';
import { getApiClient, isApiError } from '../../shared/api';

const RESEND_SECONDS = 30;
/**
 * Requests a password-reset email. The reply is the same whether or not the address belongs to an account.
 */
export function ForgotPasswordPage() {
  const { t } = useTranslation();
  const id = useId();
  const form = useForm<EmailValues>({ resolver: zodResolver(emailSchema), mode: 'onTouched', shouldFocusError: false, defaultValues: { email: '' } });
  const [pending, setPending] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [resent, setResent] = useState(false);
  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = window.setTimeout(() => setCooldown((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);
  const send = async (email: string, again = false) => {
    setPending(true);
    try { await getApiClient().requestPasswordReset(email); } catch (error) {
      setPending(false);
      form.setError('email', { type: 'server', message: isApiError(error) && error.code === 'rate-limited' ? 'authRateLimited' : 'authServiceUnavailable' });
      return;
    }
    setPending(false);
    setSentTo(email); setCooldown(RESEND_SECONDS); setResent(again);
  };
  const onSubmit = form.handleSubmit((values) => send(values.email.trim()), () => form.setFocus('email'));
  const error = form.formState.errors.email?.message;
  return <AuthShell><div className="auth-card">
    {sentTo ? <>
      <span className="auth-badge"><MailCheck size={22} aria-hidden="true" /></span>
      <h1>{t('authForgotSentTitle')}</h1>
      <p className="auth-sub" role="status">{t('authForgotSentBody', { email: sentTo })}</p>
      <div className="auth-row">
        <button type="button" className="auth-text-button" disabled={pending || cooldown > 0} onClick={() => void send(sentTo, true)}>{pending ? t('authForgotSending') : cooldown > 0 ? t('authResendIn', { seconds: cooldown }) : t('authResend')}</button>
        {resent && cooldown > 0 && <span className="auth-ok" role="status">{t('authResent')}</span>}
      </div>
    </> : <>
      <span className="auth-badge"><KeyRound size={22} aria-hidden="true" /></span>
      <h1>{t('authForgotTitle')}</h1><p className="auth-sub">{t('authForgotSubtitle')}</p>
      <form className="auth-form" onSubmit={onSubmit} noValidate aria-busy={pending}>
        <div className={`auth-field${error ? ' invalid' : ''}`}>
          <label htmlFor={`${id}-email`}>{t('authEmail')}</label>
          <div className="auth-input"><Mail size={17} aria-hidden="true" />
            <input id={`${id}-email`} type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} placeholder={t('authEmailPlaceholder')} disabled={pending}
              aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-error` : undefined} {...form.register('email')} /></div>
          {error && <p className="auth-error" id={`${id}-error`} role="alert"><AlertCircle size={14} aria-hidden="true" />{t(error)}</p>}
        </div>
        <button className="auth-submit" type="submit" disabled={pending}>{pending ? <><Loader2 className="auth-spin" size={18} aria-hidden="true" />{t('authForgotSending')}</> : <>{t('authForgotSend')}<ArrowRight size={18} aria-hidden="true" /></>}</button>
      </form>
    </>}
    <Link className="auth-back" to="/login"><ArrowLeft size={16} aria-hidden="true" />{t('authBackToSignIn')}</Link>
  </div></AuthShell>;
}
