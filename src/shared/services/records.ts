import type { CollectionTypes } from '../types';
import { afterQueuedWrites, getRemoteRecords, isRemoteReady, loadRemoteRecords, saveRemoteRecords } from './remote-records';

export type { CollectionTypes };

/**
 * The one way screens and services read and write shared records. Records come from the API: they are loaded
 * into memory after sign-in and saves are sent to the server (`remote-records.ts`). Reads stay synchronous.
 */
type RecordSource = <K extends keyof CollectionTypes>(collection: K) => CollectionTypes[K][];
let override: RecordSource | null = null;

/**
 * SERVER USE: runs `task` with `getRecords` reading from `source` instead of the browser's loaded records, so shared
 * code (methodology and template registries) can run on the server against database records. Synchronous only.
 */
export function withRecordSource<T>(source: RecordSource, task: () => T): T {
  const previous = override;
  override = source;
  try { return task(); } finally { override = previous; }
}

export function getRecords<K extends keyof CollectionTypes>(collection: K): CollectionTypes[K][] {
  return override ? override(collection) : getRemoteRecords(collection);
}

/** Replace a collection. Only the records that changed are sent. Returns false when the change cannot be stored. */
export function saveRecords<K extends keyof CollectionTypes>(collection: K, records: CollectionTypes[K][]): boolean {
  return saveRemoteRecords(collection, records);
}

/** Insert or replace a record by stable ID. */
export function upsertRecord<K extends keyof CollectionTypes>(collection: K, record: CollectionTypes[K] & { id: string }): boolean {
  const records = getRecords(collection) as Array<CollectionTypes[K] & { id: string }>;
  const index = records.findIndex((item) => item.id === record.id);
  if (index < 0) records.push(record);
  else records[index] = record;
  return saveRecords(collection, records);
}

/** Remove a record by stable ID. */
export function removeRecord<K extends keyof CollectionTypes>(collection: K, id: string): boolean {
  const records = getRecords(collection) as Array<CollectionTypes[K] & { id: string }>;
  return saveRecords(collection, records.filter((item) => item.id !== id));
}

/** True when `getRecords` has data to return. */
export const recordsReady = (): boolean => isRemoteReady();

/** Makes sure records are loaded. Resolves at once when already loaded. */
export async function ensureRecordsLoaded(): Promise<void> {
  if (recordsReady()) return;
  await loadRemoteRecords();
}

/** Reloads every record from the server, for example after a change made through a dedicated endpoint (the profile page). */
export const refreshRecords = (): Promise<void> => loadRemoteRecords();

/** Resolves once the saves made so far have reached the server, e.g. before reporting something about a new record. */
export const afterPendingSaves = (): Promise<void> => afterQueuedWrites();
