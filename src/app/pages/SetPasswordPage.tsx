import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, ArrowLeft, ArrowRight, Check, CheckCircle2, Eye, EyeOff, Loader2, LockKeyhole, MailWarning, UserPlus } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AuthShell } from './login/AuthShell';
import { newPasswordSchema, passwordStrength, type NewPasswordValues } from './login/password-schema';
import { writeRememberedEmail } from '../../storage/local-storage';
import { getApiClient, isApiError, type PasswordTokenInfo } from '../../shared/api';

/**
 * Set-password screen for an invitation (`invite`) or a password reset (`reset`). The emailed link carries
 * `?token=`; the server checks it and stores the new password (hashed).
 */
export function SetPasswordPage({ mode }: { mode: 'invite' | 'reset' }) {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const id = useId();
  const token = params.get('token') ?? '';
  const [tokenInfo, setTokenInfo] = useState<PasswordTokenInfo | null | undefined>(undefined);
  const [submitError, setSubmitError] = useState('');
  useEffect(() => {
    if (!token) { setTokenInfo(null); return; }
    let active = true;
    getApiClient().checkPasswordToken(token).then((info) => { if (active) setTokenInfo(info.purpose === mode ? info : null); }, () => { if (active) setTokenInfo(null); });
    return () => { active = false; };
  }, [token, mode]);
  const person = tokenInfo ? { name: tokenInfo.name, email: tokenInfo.email, role: tokenInfo.role } : null;
  const form = useForm<NewPasswordValues>({ resolver: zodResolver(newPasswordSchema), mode: 'onTouched', shouldFocusError: false, defaultValues: { password: '', confirm: '' } });
  const password = useWatch({ control: form.control, name: 'password' });
  const [show, setShow] = useState(false);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);
  const errors = form.formState.errors;
  const strength = passwordStrength(password);
  const rules = [['authRuleLength', password.length >= 8], ['authRuleLetter', /[A-Za-z]/.test(password)], ['authRuleNumber', /\d/.test(password)]] as const;
  const onSubmit = form.handleSubmit(async (values) => {
    setPending(true); setSubmitError('');
    try { await getApiClient().setPassword(token, values.password); } catch (error) {
      setPending(false);
      if (isApiError(error) && error.code === 'not-found') { setTokenInfo(null); return; }
      setSubmitError(isApiError(error) ? error.message : t('authServiceUnavailable'));
      return;
    }
    setPending(false); setDone(true);
  }, (invalid) => form.setFocus(invalid.password ? 'password' : 'confirm'));

  if (tokenInfo === undefined) return <AuthShell><div className="auth-card" role="status"><Loader2 size={22} className="auth-spin" aria-hidden="true" /><p className="auth-sub">{t('loading')}</p></div></AuthShell>;

  if (!person) return <AuthShell><div className="auth-card">
    <span className="auth-badge warn"><MailWarning size={22} aria-hidden="true" /></span>
    <h1>{t('authLinkInvalidTitle')}</h1><p className="auth-sub">{t('authLinkInvalidBody')}</p>
    {mode === 'reset' && <Link className="auth-submit auth-link-button" to="/forgot-password">{t('authRequestNewLink')}<ArrowRight size={18} aria-hidden="true" /></Link>}
    <Link className="auth-back" to="/login"><ArrowLeft size={16} aria-hidden="true" />{t('authBackToSignIn')}</Link>
  </div></AuthShell>;

  if (done) return <AuthShell><div className="auth-card">
    <span className="auth-badge ok"><CheckCircle2 size={22} aria-hidden="true" /></span>
    <h1>{t(mode === 'invite' ? 'authDoneInvite' : 'authDoneReset')}</h1>
    <p className="auth-sub" role="status">{t('authDoneBody')}</p>
    <button type="button" className="auth-submit" onClick={() => { writeRememberedEmail(person.email); navigate('/login'); }}>{t('authContinue')}<ArrowRight size={18} aria-hidden="true" /></button>
  </div></AuthShell>;

  const field = (name: 'password' | 'confirm', label: string, autoComplete: string) => {
    const err = errors[name]?.message;
    return <div className={`auth-field${err ? ' invalid' : ''}`}>
      <label htmlFor={`${id}-${name}`}>{label}</label>
      <div className="auth-input"><LockKeyhole size={17} aria-hidden="true" />
        <input id={`${id}-${name}`} type={show ? 'text' : 'password'} autoComplete={autoComplete} disabled={pending} aria-invalid={err ? true : undefined} aria-describedby={err ? `${id}-${name}-error` : undefined} {...form.register(name)} />
        {name === 'password' && <button type="button" className="auth-eye" onClick={() => setShow((value) => !value)} aria-pressed={show} aria-label={t(show ? 'authHidePassword' : 'authShowPassword')} disabled={pending}>{show ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}</button>}
      </div>
      {err && <p className="auth-error" id={`${id}-${name}-error`} role="alert"><AlertCircle size={14} aria-hidden="true" />{t(err)}</p>}
    </div>;
  };
  return <AuthShell><div className="auth-card">
    <span className="auth-badge"><UserPlus size={22} aria-hidden="true" /></span>
    <h1>{t(mode === 'invite' ? 'authInviteTitle' : 'authResetTitle')}</h1>
    <p className="auth-sub">{mode === 'invite' ? t('authInviteSubtitle', { name: person.name, role: t(`roles.${person.role}`) }) : t('authResetSubtitle', { email: person.email })}</p>
    <form className="auth-form" onSubmit={onSubmit} noValidate aria-busy={pending}>
      {field('password', t('authNewPassword'), 'new-password')}
      <div className="auth-meter" aria-live="polite">
        <div className={`auth-meter-bar ${password ? strength : ''}`} aria-hidden="true"><i /><i /><i /></div>
        <span>{password ? `${t('authStrength')}: ${t(`authStrength_${strength}`)}` : t('authStrength')}</span>
      </div>
      <ul className="auth-rules" aria-label={t('authRules')}>{rules.map(([key, ok]) => <li key={key} className={ok ? 'ok' : ''}><Check size={14} aria-hidden="true" />{t(key)}</li>)}</ul>
      {field('confirm', t('authConfirm'), 'new-password')}
      <button className="auth-submit" type="submit" disabled={pending}>{pending ? <><Loader2 className="auth-spin" size={18} aria-hidden="true" />{t('authSaving')}</> : <>{t(mode === 'invite' ? 'authActivate' : 'authSaveNew')}<ArrowRight size={18} aria-hidden="true" /></>}</button>
      {submitError && <p className="auth-sub" role="alert" style={{ color: 'var(--danger)' }}>{submitError}</p>}
    </form>
    <Link className="auth-back" to="/login"><ArrowLeft size={16} aria-hidden="true" />{t('authBackToSignIn')}</Link>
  </div></AuthShell>;
}
