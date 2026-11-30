import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description?: string;
  action?: ReactNode;
  /** `search` is for "no results for these filters"; `compact` fits inside small cards. */
  variant?: 'default' | 'search' | 'compact';
  className?: string;
}

/** Illustrated empty state used for no data, no results and first-run situations. */
export function EmptyState({ icon: Icon, title, description, action, variant = 'default', className = '' }: EmptyStateProps) {
  return <div className={`empty-state ${variant} ${className}`.trim()} role="status">
    <div className="empty-art" aria-hidden="true"><span className="empty-ring r1" /><span className="empty-ring r2" /><span className="empty-dot d1" /><span className="empty-dot d2" /><span className="empty-dot d3" /><span className="empty-icon"><Icon size={variant === 'compact' ? 22 : 28} /></span></div>
    <strong>{title}</strong>
    {description && <p>{description}</p>}
    {action && <div className="empty-action">{action}</div>}
  </div>;
}
