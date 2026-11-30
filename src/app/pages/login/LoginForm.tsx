import { AlertCircle, ArrowRight, Eye, EyeOff, Loader2, LockKeyhole, Mail } from 'lucide-react';
import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { useLoginForm } from './use-login-form';

type LoginController = ReturnType<typeof useLoginForm>;

/** The email and password form shared by both login designs. Skins differ only in CSS. */
export function LoginForm({ controller }: { controller: LoginController }) {
  const { t } = useTranslation();
  const { form, pending, capsLock, onSubmit, onPasswordKey, setCapsLock } = controller;
  const { register, formState: { errors } } = form;
  const [showPassword, setShowPassword] = useState(false);
  const id = useId();
  const emailId = `${id}-email`; const passwordId = `${id}-password`;
  const emailError = errors.email?.message; const passwordError = errors.password?.message;
  const passwordRegister = register('password');
  return <form className="auth-form" onSubmit={onSubmit} noValidate aria-busy={pending}>
    <div className={`auth-field${emailError ? ' invalid' : ''}`}>
      <label htmlFor={emailId}>{t('authEmail')}</label>
      <div className="auth-input"><Mail size={17} aria-hidden="true" />
        <input id={emailId} type="email" inputMode="email" autoComplete="username" autoCapitalize="none" spellCheck={false} placeholder={t('authEmailPlaceholder')} disabled={pending}
          aria-invalid={emailError ? true : undefined} aria-describedby={emailError ? `${emailId}-error` : undefined} {...register('email')} /></div>
      {emailError && <p className="auth-error" id={`${emailId}-error`} role="alert"><AlertCircle size={14} aria-hidden="true" />{t(emailError)}</p>}
    </div>
    <div className={`auth-field${passwordError ? ' invalid' : ''}`}>
      <div className="auth-label-row"><label htmlFor={passwordId}>{t('authPassword')}</label><Link className="auth-forgot" to="/forgot-password">{t('authForgotLink')}</Link></div>
      <div className="auth-input"><LockKeyhole size={17} aria-hidden="true" />
        <input id={passwordId} type={showPassword ? 'text' : 'password'} autoComplete="current-password" placeholder={t('authPasswordPlaceholder')} disabled={pending}
          aria-invalid={passwordError ? true : undefined} aria-describedby={[passwordError ? `${passwordId}-error` : '', capsLock ? `${passwordId}-caps` : ''].filter(Boolean).join(' ') || undefined}
          {...passwordRegister} onKeyUp={onPasswordKey} onKeyDown={onPasswordKey} onBlur={(event) => { setCapsLock(false); void passwordRegister.onBlur(event); }} />
        <button type="button" className="auth-eye" onClick={() => setShowPassword((value) => !value)} aria-pressed={showPassword} aria-label={t(showPassword ? 'authHidePassword' : 'authShowPassword')} disabled={pending}>
          {showPassword ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}</button></div>
      {capsLock && !passwordError && <p className="auth-hint" id={`${passwordId}-caps`} role="status"><AlertCircle size={14} aria-hidden="true" />{t('authCapsLock')}</p>}
      {passwordError && <p className="auth-error" id={`${passwordId}-error`} role="alert"><AlertCircle size={14} aria-hidden="true" />{t(passwordError)}</p>}
    </div>
    <label className="auth-check"><input type="checkbox" disabled={pending} {...register('remember')} /><span>{t('authRemember')}</span></label>
    <button className="auth-submit" type="submit" disabled={pending}>{pending ? <><Loader2 className="auth-spin" size={18} aria-hidden="true" />{t('authSigningIn')}</> : <>{t('authSignIn')}<ArrowRight size={18} aria-hidden="true" /></>}</button>
  </form>;
}
