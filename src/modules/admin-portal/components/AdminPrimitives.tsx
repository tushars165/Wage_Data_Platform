import { FileText, Inbox, X, type LucideIcon } from 'lucide-react';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { EmptyState } from '../../../shared/components/EmptyState';

export function AdminModal({ title, subtitle, icon: Icon = FileText, onClose, children, closeLabel, wide = false }: { title: string; subtitle?: string; icon?: LucideIcon; onClose: () => void; children: ReactNode; closeLabel: string; wide?: boolean }) {
  const titleId = useId();
  const bodyRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const esc = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    document.addEventListener('keydown', esc);
    bodyRef.current?.querySelector<HTMLElement>('input:not([type=checkbox]):not([type=hidden]), select, textarea')?.focus();
    return () => { document.removeEventListener('keydown', esc); document.body.style.overflow = overflow; previous?.focus?.(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <div className="admin-dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className={`admin-dialog${wide ? ' wide' : ''}`} role="dialog" aria-modal="true" aria-labelledby={titleId}>
      <header className="admin-dialog-header"><span className="admin-dialog-icon"><Icon size={20} /></span><div><h2 id={titleId}>{title}</h2>{subtitle && <p>{subtitle}</p>}</div><button type="button" className="admin-icon-button" onClick={onClose} aria-label={closeLabel}><X size={17} /></button></header>
      <div className="admin-dialog-body" ref={bodyRef}>{children}</div>
    </section>
  </div>;
}

export function AdminPageHeader({ title, subtitle, action }: { title: string; subtitle: string; action?: ReactNode }) {
  return <header className="admin-page-header"><div><span className="admin-eyebrow"><span className="pulse-dot" />{title}</span><h1>{title}</h1><p>{subtitle}</p></div>{action && <div className="admin-page-action">{action}</div>}</header>;
}

export function AdminEmptyState({ text, title, description, icon = Inbox, variant = 'default', action }: { text?: string; title?: string; description?: string; icon?: LucideIcon; variant?: 'default' | 'search' | 'compact'; action?: ReactNode }) {
  return <EmptyState icon={icon} title={title ?? text ?? ''} description={description} variant={variant} action={action} />;
}
