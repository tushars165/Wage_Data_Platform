import { Check } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

function UsFlag() {
  return <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" className="flag"><defs><clipPath id="flag-us"><circle cx="12" cy="12" r="12" /></clipPath></defs><g clipPath="url(#flag-us)"><rect width="24" height="24" fill="#fff" />{[0, 2, 4, 6, 8, 10, 12].map((i) => <rect key={i} y={i * 24 / 13 * 1} width="24" height={24 / 13} fill="#d9304f" transform={`translate(0 ${i * 24 / 13})`} />)}<rect width="11" height={24 * 7 / 13} fill="#2b4a9b" /></g></svg>;
}
function CnFlag() {
  return <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" className="flag"><defs><clipPath id="flag-cn"><circle cx="12" cy="12" r="12" /></clipPath></defs><g clipPath="url(#flag-cn)"><rect width="24" height="24" fill="#de2910" /><path fill="#ffde00" d="m6 3.2 1 3H10l-2.5 1.8.9 3L6 9.200 3.600 11l.9-3L2 6.200h3z" /></g></svg>;
}
const flags = { en: <UsFlag />, 'zh-CN': <CnFlag /> };

export function LanguageSwitcher() {
  const { t, i18n } = useTranslation();
  const language = (i18n.resolvedLanguage ?? 'en') as 'en' | 'zh-CN';
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (event: MouseEvent) => { if (!ref.current?.contains(event.target as Node)) setOpen(false); };
    const esc = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', close); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [open]);
  const options: Array<{ code: 'en' | 'zh-CN'; label: string; short: string }> = [{ code: 'en', label: t('english'), short: 'EN' }, { code: 'zh-CN', label: t('chinese'), short: 'ZH' }];
  const current = options.find((item) => item.code === language) ?? options[0];
  return <div className="lang-switch" ref={ref}>
    <button type="button" className="lang-button" aria-haspopup="menu" aria-expanded={open} aria-label={t('language')} onClick={() => setOpen((value) => !value)}>{flags[current.code]}<span>{current.short}</span></button>
    {open && <div className="lang-menu" role="menu">{options.map((item) => <button type="button" role="menuitemradio" aria-checked={item.code === language} key={item.code} className={item.code === language ? 'active' : ''} onClick={() => { void i18n.changeLanguage(item.code); setOpen(false); }}>{flags[item.code]}<span>{item.label}</span>{item.code === language && <Check size={15} />}</button>)}</div>}
  </div>;
}
