import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, Building2, Check, CheckCircle2, Eye, EyeOff, Globe, History, KeyRound, Loader2, Mail, Moon, ShieldCheck, Sun, UserRound } from 'lucide-react';
import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { getApiClient, isApiError } from '../../shared/api';
import { refreshRecords } from '../../shared/services/records';
import { getActivityLogs, getFacilities, getOrganizations, getPartners, getSupplierById } from '../../shared/utils/demo-data';
import { getSupplierFacilityIds } from '../../shared/utils/supplier-scope';
import { initials } from '../layouts/PortalLayout';
import { useSession } from '../providers/SessionProvider';
import { useTheme } from '../providers/ThemeProvider';
import { changePasswordSchema, passwordStrength, type ChangePasswordValues } from './login/password-schema';

type Notice = { kind: 'ok' | 'error'; text: string } | null;

/**
 * The signed-in user's own page, in both portals. The name and password go through dedicated endpoints
 * (PUT /auth/me, POST /auth/change-password), so no manage-users permission is needed; role, email and data scope
 * stay with administrators. Language and theme are browser preferences.
 */
export function ProfilePage() {
  const { t, i18n } = useTranslation();
  const { user } = useSession();
  if (!user) return null;

  const organizationId = user.organizationId ?? (user.supplierId ? getSupplierById(user.supplierId)?.organizationId : undefined);
  const organization = organizationId ? getOrganizations().find((item) => item.id === organizationId) : undefined;
  const partnerId = user.partnerId ?? (user.supplierId ? getSupplierById(user.supplierId)?.partnerId : undefined);
  const partner = partnerId ? getPartners().find((item) => item.id === partnerId) : undefined;
  const supplier = user.supplierId ? getSupplierById(user.supplierId) : undefined;

  return <div className="profile-page">
    <section className="profile-hero" aria-labelledby="profile-title">
      <span className="avatar profile-avatar" aria-hidden="true">{initials(user)}</span>
      <div className="profile-hero-copy">
        <span className="profile-eyebrow">{t('profile')}</span>
        <h1 id="profile-title">{user.name}</h1>
        <p><Mail size={15} aria-hidden="true" />{user.email}</p>
      </div>
      <span className="profile-role"><ShieldCheck size={15} aria-hidden="true" />{t(`roles.${user.role}`)}</span>
    </section>

    <div className="profile-grid">
      <div className="profile-column">
        <AccountCard key={user.id} name={user.name} email={user.email} role={t(`roles.${user.role}`)}
          rows={[
            organization && { label: t('profileOrganization'), value: organization.name },
            partner && { label: t('profilePartner'), value: partner.name },
            supplier && { label: t('profileSupplier'), value: supplier.name },
          ]}
          facilities={user.supplierId ? <FacilityScope /> : null} />
        <PasswordCard />
      </div>
      <div className="profile-column">
        <PreferencesCard language={(i18n.resolvedLanguage ?? 'en') as 'en' | 'zh-CN'} />
        <ActivityCard userId={user.id} />
      </div>
    </div>
  </div>;
}

function Card({ icon: Icon, title, hint, children }: { icon: typeof UserRound; title: string; hint?: string; children: ReactNode }) {
  const id = useId();
  return <section className="profile-card" aria-labelledby={id}>
    <header className="profile-card-head"><span className="profile-card-icon" aria-hidden="true"><Icon size={17} /></span><div><h2 id={id}>{title}</h2>{hint && <p>{hint}</p>}</div></header>
    <div className="profile-card-body">{children}</div>
  </section>;
}

function NoticeLine({ notice }: { notice: Notice }) {
  if (!notice) return null;
  return <p className={`profile-notice ${notice.kind}`} role={notice.kind === 'error' ? 'alert' : 'status'}>
    {notice.kind === 'ok' ? <CheckCircle2 size={15} aria-hidden="true" /> : <AlertCircle size={15} aria-hidden="true" />}{notice.text}
  </p>;
}

function AccountCard({ name, email, role, rows, facilities }: { name: string; email: string; role: string; rows: Array<{ label: string; value: string } | false | undefined>; facilities: ReactNode }) {
  const { t } = useTranslation();
  const id = useId();
  const [value, setValue] = useState(name);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const trimmed = value.trim();
  const dirty = trimmed !== name;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setNotice(null);
    if (!trimmed) { setError(t('profileNameRequired')); return; }
    if (trimmed.length > 120) { setError(t('profileNameLong')); return; }
    setError(''); setPending(true);
    try {
      const saved = await getApiClient().updateProfile({ name: trimmed });
      setValue(saved.name);
      await refreshRecords().catch(() => undefined);
      setNotice({ kind: 'ok', text: t('profileNameSaved') });
    } catch (caught) {
      setNotice({ kind: 'error', text: isApiError(caught) ? caught.message : t('profileSaveFailed') });
    } finally { setPending(false); }
  };

  return <Card icon={UserRound} title={t('profileDetails')} hint={t('profileDetailsHint')}>
    <form className="profile-form" onSubmit={submit} noValidate aria-busy={pending}>
      <label className="profile-field" htmlFor={`${id}-name`}>
        <span>{t('profileName')}</span>
        <div className="profile-inline">
          <input id={`${id}-name`} value={value} maxLength={160} autoComplete="name" disabled={pending}
            aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-name-error` : undefined}
            onChange={(event) => { setValue(event.target.value); setError(''); setNotice(null); }} />
          <button type="submit" className="primary-button" disabled={pending || !dirty}>{pending ? <Loader2 size={16} className="auth-spin" aria-hidden="true" /> : <Check size={16} aria-hidden="true" />}{t('profileSaveName')}</button>
        </div>
        {error && <small className="field-error" id={`${id}-name-error`} role="alert">{error}</small>}
      </label>
      <NoticeLine notice={notice} />
    </form>
    <dl className="profile-facts">
      <div><dt>{t('profileEmail')}</dt><dd>{email}</dd></div>
      <div><dt>{t('profileRole')}</dt><dd>{role}</dd></div>
      {rows.filter((row): row is { label: string; value: string } => !!row).map((row) => <div key={row.label}><dt>{row.label}</dt><dd>{row.value}</dd></div>)}
      {facilities}
    </dl>
  </Card>;
}

function FacilityScope() {
  const { t } = useTranslation();
  const { user } = useSession();
  const facilities = getFacilities();
  const ids = getSupplierFacilityIds(user, facilities);
  const own = user?.supplierId ? facilities.filter((facility) => facility.supplierId === user.supplierId) : [];
  const scoped = own.filter((facility) => ids.has(facility.id));
  const all = scoped.length > 0 && scoped.length === own.length && user?.role === 'supplier-admin';
  return <div className="profile-facts-wide"><dt><Building2 size={14} aria-hidden="true" />{t('profileFacilities')}</dt>
    <dd>{scoped.length === 0 ? t('profileNoFacilities') : all ? t('profileAllFacilities', { count: scoped.length }) : <ul className="profile-tags">{scoped.map((facility) => <li key={facility.id}>{facility.name}</li>)}</ul>}</dd>
  </div>;
}

function PasswordCard() {
  const { t } = useTranslation();
  const id = useId();
  const form = useForm<ChangePasswordValues>({ resolver: zodResolver(changePasswordSchema), mode: 'onTouched', defaultValues: { current: '', password: '', confirm: '' } });
  const password = useWatch({ control: form.control, name: 'password' });
  const [show, setShow] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const errors = form.formState.errors;
  const pending = form.formState.isSubmitting;
  const strength = passwordStrength(password);
  const rules = [['authRuleLength', password.length >= 8], ['authRuleLetter', /[A-Za-z]/.test(password)], ['authRuleNumber', /\d/.test(password)]] as const;

  const onSubmit = form.handleSubmit(async (values) => {
    setNotice(null);
    try {
      await getApiClient().changePassword({ currentPassword: values.current, newPassword: values.password });
      form.reset();
      setNotice({ kind: 'ok', text: t('profilePasswordChanged') });
    } catch (caught) {
      if (isApiError(caught) && caught.code === 'invalid-credentials') { form.setError('current', { message: 'profileCurrentWrong' }, { shouldFocus: true }); return; }
      if (isApiError(caught) && caught.code === 'rate-limited') { setNotice({ kind: 'error', text: t('authRateLimited') }); return; }
      setNotice({ kind: 'error', text: isApiError(caught) ? caught.message : t('profileSaveFailed') });
    }
  });

  const field = (name: keyof ChangePasswordValues, label: string, autoComplete: string) => {
    const message = errors[name]?.message;
    return <label className="profile-field" htmlFor={`${id}-${name}`}>
      <span>{label}</span>
      <div className="profile-password-input">
        <input id={`${id}-${name}`} type={show ? 'text' : 'password'} autoComplete={autoComplete} disabled={pending}
          aria-invalid={message ? true : undefined} aria-describedby={message ? `${id}-${name}-error` : undefined} {...form.register(name, { onChange: () => setNotice(null) })} />
        {name === 'current' && <button type="button" className="icon-button" onClick={() => setShow((value) => !value)} aria-pressed={show} aria-label={t(show ? 'authHidePassword' : 'authShowPassword')}>{show ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}</button>}
      </div>
      {message && <small className="field-error" id={`${id}-${name}-error`} role="alert">{t(message)}</small>}
    </label>;
  };

  return <Card icon={KeyRound} title={t('profilePassword')} hint={t('profilePasswordHint')}>
    <form className="profile-form" onSubmit={onSubmit} noValidate aria-busy={pending}>
      {field('current', t('profileCurrentPassword'), 'current-password')}
      <div className="profile-two">
        {field('password', t('authNewPassword'), 'new-password')}
        {field('confirm', t('authConfirm'), 'new-password')}
      </div>
      <div className="profile-strength" aria-live="polite">
        <div className={`auth-meter-bar ${password ? strength : ''}`} aria-hidden="true"><i /><i /><i /></div>
        <span>{password ? `${t('authStrength')}: ${t(`authStrength_${strength}`)}` : t('authStrength')}</span>
        <ul className="auth-rules" aria-label={t('authRules')}>{rules.map(([key, ok]) => <li key={key} className={ok ? 'ok' : ''}><Check size={13} aria-hidden="true" />{t(key)}</li>)}</ul>
      </div>
      <div className="profile-actions">
        <NoticeLine notice={notice} />
        <button type="submit" className="primary-button" disabled={pending}>{pending ? <Loader2 size={16} className="auth-spin" aria-hidden="true" /> : <KeyRound size={16} aria-hidden="true" />}{t('profileChangePassword')}</button>
      </div>
    </form>
  </Card>;
}

function PreferencesCard({ language }: { language: 'en' | 'zh-CN' }) {
  const { t, i18n } = useTranslation();
  const { theme, toggleTheme } = useTheme();
  const languages = [{ code: 'en', label: t('english') }, { code: 'zh-CN', label: t('chinese') }] as const;
  const themes = [{ code: 'light', label: t('profileLight'), icon: Sun }, { code: 'dark', label: t('profileDark'), icon: Moon }] as const;
  return <Card icon={Globe} title={t('profilePreferences')} hint={t('profilePreferencesHint')}>
    <div className="profile-pref">
      <span id="profile-language">{t('language')}</span>
      <div className="profile-segmented" role="radiogroup" aria-labelledby="profile-language">
        {languages.map((item) => <button key={item.code} type="button" role="radio" aria-checked={language === item.code} className={language === item.code ? 'active' : ''} onClick={() => { void i18n.changeLanguage(item.code); }}>{item.label}</button>)}
      </div>
    </div>
    <div className="profile-pref">
      <span id="profile-theme">{t('profileTheme')}</span>
      <div className="profile-segmented" role="radiogroup" aria-labelledby="profile-theme">
        {themes.map(({ code, label, icon: Icon }) => <button key={code} type="button" role="radio" aria-checked={theme === code} className={theme === code ? 'active' : ''} onClick={() => { if (theme !== code) toggleTheme(); }}><Icon size={15} aria-hidden="true" />{label}</button>)}
      </div>
    </div>
  </Card>;
}

function ActivityCard({ userId }: { userId: string }) {
  const { t, i18n } = useTranslation();
  // Read on every render: the session re-renders the page whenever records reload.
  const entries = getActivityLogs().filter((row) => row.actorId === userId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 6);
  return <Card icon={History} title={t('profileActivity')}>
    {entries.length === 0 ? <p className="profile-empty">{t('profileNoActivity')}</p> : <ol className="profile-activity">
      {entries.map((entry) => <li key={entry.id}><span className="profile-activity-dot" aria-hidden="true" /><div><strong>{entry.summary}</strong><time dateTime={entry.createdAt}>{new Date(entry.createdAt).toLocaleString(i18n.language)}</time></div></li>)}
    </ol>}
  </Card>;
}
