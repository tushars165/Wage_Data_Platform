import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import type { SortState } from '../hooks/use-sortable';

interface SortableThProps { label: string; sortKey: string; sort: SortState | null; onToggle: (key: string) => void; className?: string; }

/** Table header cell with a sort toggle, in the Paces "label ↑↓" style. */
export function SortableTh({ label, sortKey, sort, onToggle, className }: SortableThProps) {
  const active = sort?.key === sortKey;
  const ariaSort = active ? (sort.direction === 'asc' ? 'ascending' : 'descending') : 'none';
  const Icon = !active ? ArrowUpDown : sort.direction === 'asc' ? ArrowUp : ArrowDown;
  return <th className={className} aria-sort={ariaSort}><button type="button" className={`sort-th${active ? ' is-active' : ''}`} onClick={() => onToggle(sortKey)}>{label}<Icon size={13} aria-hidden="true" /></button></th>;
}
