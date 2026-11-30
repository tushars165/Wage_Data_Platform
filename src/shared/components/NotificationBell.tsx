import { Bell, CheckCheck } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { buildNotifications, markNotificationsRead, readNotificationIds } from '../notifications';
import type { Permission, User } from '../types';
import './workflow.css';

/** Bell in the top bar with the user's notifications. Rebuilt from the records on every render, so it stays current. */
export function NotificationBell({ user, permissions }: { user: User | null; permissions: Permission[] }) {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const [, setReadVersion] = useState(0);
  const wrapRef = useRef<HTMLDivElement>(null);
  const items = buildNotifications(user, permissions);
  const read = user ? readNotificationIds(user.id) : new Set<string>();
  const unread = items.filter((item) => !read.has(item.id));

  useEffect(() => {
    if (!open) return undefined;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === 'Escape' : !wrapRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', close); };
  }, [open]);

  if (!user) return null;
  const markRead = (ids: string[]) => { markNotificationsRead(user.id, ids, items); setReadVersion((version) => version + 1); };
  const when = (date: string) => new Date(date.length === 10 ? `${date}T00:00:00` : date).toLocaleDateString(i18n.language, { day: 'numeric', month: 'short', year: 'numeric' });

  return <div className="notify-wrap" ref={wrapRef}>
    <button type="button" className="icon-button notify-button" aria-label={unread.length ? t('notify.openUnread', { count: unread.length }) : t('notify.open')} aria-expanded={open} aria-haspopup="true" onClick={() => setOpen((value) => !value)}>
      <Bell size={18} />{unread.length > 0 && <span className="notify-badge" aria-hidden="true">{unread.length > 9 ? '9+' : unread.length}</span>}
    </button>
    {open && <div className="notify-panel" role="dialog" aria-label={t('notify.title')}>
      <div className="notify-head"><strong>{t('notify.title')}</strong>{unread.length > 0 && <button type="button" className="notify-mark" onClick={() => markRead(items.map((item) => item.id))}><CheckCheck size={14} />{t('notify.markAll')}</button>}</div>
      {items.length === 0 ? <p className="notify-empty">{t('notify.empty')}</p> : <ul className="notify-list">{items.map((item) => <li key={item.id} className={`notify-item tone-${item.tone}${read.has(item.id) ? '' : ' unread'}`}>
        <Link to={item.link} onClick={() => { markRead([item.id]); setOpen(false); }}>
          <span className="notify-dot" aria-hidden="true" />
          <span className="notify-copy"><strong>{t(`notify.kinds.${item.kind}.title`, item.params)}</strong><span>{t(`notify.kinds.${item.kind}.detail`, item.params)}</span><small>{when(item.date)}</small></span>
        </Link>
      </li>)}</ul>}
    </div>}
  </div>;
}
