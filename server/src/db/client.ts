import { mkdirSync } from 'node:fs';
import type { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import { drizzle as drizzlePg } from 'drizzle-orm/node-postgres';
import { migrate as migratePg } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { config } from '../config';
import * as schema from './schema';

/** Loads a development-only module at run time, out of the bundler's sight. */
const devOnly = <T,>(name: string): Promise<T> => import(/* webpackIgnore: true */ /* turbopackIgnore: true */ name) as Promise<T>;

/** Migration history stays in the app's own schema too. */
const migrationOptions = () => ({ migrationsFolder: config.migrationsDir, migrationsSchema: 'wage', migrationsTable: '__drizzle_migrations' });

/** An open connection: the PostgreSQL pool, or the embedded PGlite database. Holds no schema knowledge. */
export type Connection =
  | { kind: 'postgres'; client: pg.Pool }
  | { kind: 'pglite'; client: import('@electric-sql/pglite').PGlite };

/**
 * Opens a connection. With DATABASE_URL: a real PostgreSQL server (Supabase in production). Without: embedded
 * PGlite (PostgreSQL compiled to WebAssembly, a development dependency) in server/.data, so local development needs no install.
 * Both speak the same SQL and use the same migrations.
 */
export async function openConnection(): Promise<Connection> {
  if (config.databaseUrl) {
    // Serverless functions each hold their own pool: keep it small, and let idle connections go quickly.
    return { kind: 'postgres', client: new pg.Pool({ connectionString: config.databaseUrl, max: Number(process.env.DATABASE_POOL_MAX ?? 3), idleTimeoutMillis: 10_000 }) };
  }
  // Development and tests only. The module name is passed as a value so the bundler and Vercel's file tracing do not
  // follow it: production (which requires DATABASE_URL) never carries the embedded database.
  const { PGlite } = await devOnly<typeof import('@electric-sql/pglite')>('@electric-sql/pglite');
  const inMemory = config.pgliteDir.startsWith('memory://');
  if (!inMemory) mkdirSync(config.pgliteDir, { recursive: true });
  return { kind: 'pglite', client: new PGlite(inMemory ? undefined : config.pgliteDir) };
}

/**
 * The query builder on a connection, built from this module's schema. Build a new one whenever the schema module is
 * loaded again (development hot reloads): the builder remembers each table's columns the first time it sees the
 * table, so one built before a column was added cannot query that column.
 */
export async function databaseOn(connection: Connection) {
  if (connection.kind === 'postgres') {
    const pool = connection.client;
    const db = drizzlePg({ client: pool, schema, casing: 'snake_case' });
    return {
      db: db as unknown as Database,
      kind: 'postgres' as const,
      migrate: () => migratePg(db, migrationOptions()),
      ping: async () => { await pool.query('select 1'); },
      close: () => pool.end(),
    };
  }
  const [{ drizzle: drizzlePglite }, { migrate: migratePglite }] = await Promise.all([
    devOnly<typeof import('drizzle-orm/pglite')>('drizzle-orm/pglite'),
    devOnly<typeof import('drizzle-orm/pglite/migrator')>('drizzle-orm/pglite/migrator'),
  ]);
  const client = connection.client;
  const db = drizzlePglite({ client, schema, casing: 'snake_case' });
  return {
    db,
    kind: 'pglite' as const,
    migrate: () => migratePglite(db, migrationOptions()),
    ping: async () => { await client.query('select 1'); },
    close: () => client.close(),
  };
}

/** Opens a connection and its query builder, for scripts and tests that use one database for their whole run. */
export async function openDatabase() {
  return databaseOn(await openConnection());
}

/** Query builder type shared by both drivers. Routes only use the common Drizzle API. */
export type Database = ReturnType<typeof drizzlePglite<typeof schema>>;
export type DatabaseHandle = Awaited<ReturnType<typeof databaseOn>>;
