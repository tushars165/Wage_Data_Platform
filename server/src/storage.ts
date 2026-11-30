import { eq } from 'drizzle-orm';
import type { Database } from './db/client';
import { documentFiles } from './db/schema';

/**
 * Where supporting-document files are kept. The routes only use this interface, so an object store (Supabase
 * Storage, S3) can replace it without touching them.
 */
export interface FileStorage {
  put(key: string, data: Buffer): Promise<void>;
  /** null when there is no file under `key`. */
  get(key: string): Promise<{ data: Buffer; size: number } | null>;
  delete(key: string): Promise<void>;
}

/**
 * Files in the database (`wage.document_files`). Documents are at most 10 MB, so this suits serverless hosts
 * without a disk, and backups cover files and records together.
 */
export function createFileStorage(db: Database): FileStorage {
  return {
    async put(key, data) {
      const row = { key, data, sizeBytes: data.length, storedAt: new Date().toISOString() };
      await db.insert(documentFiles).values(row).onConflictDoUpdate({ target: documentFiles.key, set: { data: row.data, sizeBytes: row.sizeBytes, storedAt: row.storedAt } });
    },
    async get(key) {
      const [row] = await db.select().from(documentFiles).where(eq(documentFiles.key, key));
      return row ? { data: Buffer.from(row.data), size: row.sizeBytes } : null;
    },
    async delete(key) {
      await db.delete(documentFiles).where(eq(documentFiles.key, key));
    },
  };
}
