import { getApiClient } from '../api/client';
import { COLLECTIONS, isApiError, type Collection, type EntityOf } from '../api/contract';
import { recordVersion, stableJson } from '../api/record-version';
import { setRemoteRolePermissions } from '../utils/role-permissions';
import { COLLECTIONS_WITH_CREATED_AT } from '../utils/record-order';

/**
 * Record storage: every collection is loaded from the server once after sign-in and kept in memory, so
 * screens and services keep their synchronous `getRecords()` reads. Saves update memory at once (screens
 * re-render immediately) and are sent to the server in order, one request at a time. Use the facade in
 * `records.ts`, not this file.
 *
 * Each update says which version of the record it replaces (`If-Match`). If someone else saved the record in
 * the meantime the server answers 409, the save is not applied, and the latest server data is shown.
 */

export const RECORDS_CHANGED_EVENT = 'wage-platform:records-changed';
/** detail: SyncStatus. Fired when saving starts, finishes or fails. */
export const SYNC_STATUS_EVENT = 'wage-platform:sync-status';
export type SyncStatus = { state: 'saving'; pending: number } | { state: 'saved' } | { state: 'error'; message: string };

type Row = { id: string };
const cache = new Map<Collection, Row[]>();
let ready = false;
let loadedAt = 0;
let loading: Promise<void> | null = null;
let queue: Promise<void> = Promise.resolve();
let pending = 0;

const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const emit = (name: string, detail?: unknown) => { window.dispatchEvent(detail === undefined ? new Event(name) : new CustomEvent(name, { detail })); };

export const isRemoteReady = () => ready;
export const remoteLoadedAt = () => loadedAt;
export const hasPendingWrites = () => pending > 0;
/** Resolves once every save queued so far has been sent (successfully or not). */
export const afterQueuedWrites = (): Promise<void> => queue.catch(() => undefined);

/** Loads every collection and the role-permission settings from the API in one request. Concurrent calls share one load. */
export function loadRemoteRecords(): Promise<void> {
  loading ??= (async () => {
    try {
      const { records, rolePermissions } = await getApiClient().loadAll();
      cache.clear();
      // One row per ID: a duplicated row would be counted twice on every dashboard.
      for (const collection of COLLECTIONS) cache.set(collection, [...new Map(((records[collection] ?? []) as Row[]).map((row) => [row.id, row])).values()]);
      setRemoteRolePermissions(rolePermissions);
      ready = true;
      loadedAt = Date.now();
      emit(RECORDS_CHANGED_EVENT);
    } finally {
      loading = null;
    }
  })();
  return loading;
}

/** Forgets all loaded data, for example on sign-out. */
export function clearRemoteRecords(): void {
  cache.clear();
  setRemoteRolePermissions({});
  ready = false;
  loadedAt = 0;
}

export function getRemoteRecords<C extends Collection>(collection: C): EntityOf<C>[] {
  return copy(cache.get(collection) ?? []) as unknown as EntityOf<C>[];
}

const messageOf = (error: unknown) => {
  if (isApiError(error) && error.code === 'conflict' && error.status === 409 && /changed/i.test(error.message)) {
    return `${error.message} The latest version is now shown.`;
  }
  return isApiError(error) ? error.message : 'The change could not be saved.';
};

/**
 * Runs `task` after every save already queued, with the same "Saving… / saved / error" reporting.
 * Used for work that must follow a record write, such as uploading a document file after its record.
 */
export function enqueueRemoteTask(task: () => Promise<void>, onError?: () => void): void {
  pending += 1;
  emit(SYNC_STATUS_EVENT, { state: 'saving', pending } satisfies SyncStatus);
  queue = queue.then(async () => {
    try {
      await task();
      pending -= 1;
      if (pending === 0) emit(SYNC_STATUS_EVENT, { state: 'saved' } satisfies SyncStatus);
    } catch (error) {
      pending -= 1;
      emit(SYNC_STATUS_EVENT, { state: 'error', message: messageOf(error) } satisfies SyncStatus);
      onError?.();
    }
  });
}

/** Replaces a collection in memory and sends the differences to the server. */
export function saveRemoteRecords<C extends Collection>(collection: C, records: EntityOf<C>[]): boolean {
  const before = cache.get(collection) ?? [];
  const beforeById = new Map(before.map((record) => [record.id, record]));
  // Creation time: stamped on a new record, and carried over when a screen rebuilds an existing one without it,
  // so this copy and the server's stay identical (the server keeps the first one; resources.ts).
  const stampCreated = COLLECTIONS_WITH_CREATED_AT.has(collection);
  const now = new Date().toISOString();
  const next = (copy(records) as unknown as Row[]).map((record) => {
    if (!stampCreated || (record as Row & { createdAt?: string }).createdAt) return record;
    const old = beforeById.get(record.id) as (Row & { createdAt?: string }) | undefined;
    const createdAt = old ? old.createdAt : now;
    return createdAt ? { ...record, createdAt } : record;
  });
  const nextIds = new Set(next.map((record) => record.id));
  const upserts = next.filter((record) => { const old = beforeById.get(record.id); return !old || stableJson(old) !== stableJson(record); });
  const deletes = before.filter((record) => !nextIds.has(record.id));

  cache.set(collection, next);
  emit(RECORDS_CHANGED_EVENT);
  if (upserts.length === 0 && deletes.length === 0) return true;

  const client = getApiClient();
  enqueueRemoteTask(async () => {
    for (const record of upserts) {
      const old = beforeById.get(record.id);
      const stored = await client.put(collection, record as unknown as EntityOf<C> & { id: string }, old ? { expectedVersion: await recordVersion(old) } : undefined);
      // Keep what the server stored (it may fill in fields, such as a calculated assessment), unless the record changed again meanwhile.
      const current = cache.get(collection);
      const index = current?.findIndex((item) => item.id === record.id) ?? -1;
      if (current && index >= 0 && stableJson(current[index]) === stableJson(record)) {
        current[index] = stored as unknown as Row;
        emit(RECORDS_CHANGED_EVENT);
      }
    }
    for (const record of deletes) await client.remove(collection, record.id, { expectedVersion: await recordVersion(record) });
  }, () => {
    // Do not keep showing a change that was not saved: reload what the server has, or, if the server cannot
    // be reached, go back to the records as they were before this save (unless something newer replaced them).
    void client.list(collection).then(
      (items) => { cache.set(collection, items as Row[]); emit(RECORDS_CHANGED_EVENT); },
      () => { if (cache.get(collection) === next) { cache.set(collection, before); emit(RECORDS_CHANGED_EVENT); } },
    );
  });
  return true;
}
