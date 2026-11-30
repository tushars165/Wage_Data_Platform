import type { Collection } from '../api/contract';

/**
 * Lists show the newest records first. A record's age comes from when it was created: `createdAt`, or the creation
 * time a record already carries under another name (an assignment's `assignedAt`, a document's `addedAt`).
 * Records from before `createdAt` was kept fall back to their ID: new IDs count up (`sup-007` after `sup-006`),
 * so a higher number is newer. Records with a creation time come before records without one.
 */

/** Collections whose records carry `createdAt`, set when they are first saved (shared by the browser and the server). */
export const COLLECTIONS_WITH_CREATED_AT = new Set<Collection>(['partners', 'suppliers', 'facilities', 'users', 'reportingCycles', 'regionalBenchmarks', 'wageReports']);

interface Dated { id: string; createdAt?: string; assignedAt?: string; addedAt?: string; }

const createdTime = (record: Dated): number => {
  const value = record.createdAt ?? record.assignedAt ?? record.addedAt;
  const time = value ? Date.parse(value) : Number.NaN;
  return Number.isFinite(time) ? time : Number.NaN;
};
const prefix = (id: string) => id.match(/^[^\d]*/)?.[0] ?? id;

/** Sort comparator: newer first. IDs are compared only when they share a prefix and carry a number. */
export function compareNewestFirst(a: Dated, b: Dated): number {
  const left = createdTime(a);
  const right = createdTime(b);
  if (!Number.isNaN(left) && !Number.isNaN(right) && left !== right) return right - left;
  if (!Number.isNaN(left) && Number.isNaN(right)) return -1;
  if (Number.isNaN(left) && !Number.isNaN(right)) return 1;
  if (/\d/.test(a.id) && /\d/.test(b.id) && prefix(a.id) === prefix(b.id)) return b.id.localeCompare(a.id, undefined, { numeric: true });
  return 0;
}

/** `rows`, newest first. `recordOf` picks the record when a row wraps one (for example a report row's assignment). */
export function newestFirst<T>(rows: readonly T[], recordOf: (row: T) => Dated = (row) => row as unknown as Dated): T[] {
  return [...rows].sort((a, b) => compareNewestFirst(recordOf(a), recordOf(b)));
}
