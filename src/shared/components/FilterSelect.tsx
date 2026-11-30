import { ChevronDown, type LucideIcon } from 'lucide-react';
import type { ChangeEventHandler, ReactNode } from 'react';

interface FilterSelectProps { label: string; value: string; onChange: ChangeEventHandler<HTMLSelectElement>; icon?: LucideIcon; children: ReactNode; className?: string; }

/** Rounded filter dropdown with a leading icon and chevron. Wraps a native select for accessibility. */
export function FilterSelect({ label, value, onChange, icon: Icon, children, className = '' }: FilterSelectProps) {
  return <label className={`filter-select${Icon ? ' has-icon' : ''} ${className}`.trim()}>
    <span className="sr-only">{label}</span>
    {Icon && <Icon size={16} className="filter-select-icon" aria-hidden="true" />}
    <select value={value} onChange={onChange} aria-label={label}>{children}</select>
    <ChevronDown size={15} className="filter-select-chevron" aria-hidden="true" />
  </label>;
}

export function FilterByLabel({ children }: { children: ReactNode }) { return <span className="filter-by-label">{children}</span>; }
