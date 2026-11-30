import { useMemo, useState } from 'react';

export type SortDirection = 'asc' | 'desc';
export interface SortState { key: string; direction: SortDirection; }
type SortValue = string | number | boolean | null | undefined;

/**
 * Client-side column sorting for prototype tables.
 * `accessors` maps a column key to the value to sort by. Clicking the same column cycles asc → desc → unsorted.
 */
export function useSortable<T>(rows: T[], accessors: Record<string, (row: T) => SortValue>, initial?: SortState) {
  const [sort, setSort] = useState<SortState | null>(initial ?? null);
  const sorted = useMemo(() => {
    if (!sort || !accessors[sort.key]) return rows;
    const read = accessors[sort.key];
    const factor = sort.direction === 'asc' ? 1 : -1;
    return [...rows].sort((a, b) => {
      const left = read(a);
      const right = read(b);
      if (left == null && right == null) return 0;
      if (left == null) return 1;
      if (right == null) return -1;
      if (typeof left === 'number' && typeof right === 'number') return (left - right) * factor;
      return String(left).localeCompare(String(right), undefined, { numeric: true, sensitivity: 'base' }) * factor;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, sort]);
  const toggle = (key: string) => setSort((current) => {
    if (!current || current.key !== key) return { key, direction: 'asc' };
    if (current.direction === 'asc') return { key, direction: 'desc' };
    return null;
  });
  return { sorted, sort, toggle };
}
