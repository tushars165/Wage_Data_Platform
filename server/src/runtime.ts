import { createApi, type Api } from './api';
import { config } from './config';
import { databaseOn, openConnection, type Connection } from './db/client';
import { prepareDatabase } from './db/migrate';

/** The deployment has no DATABASE_URL. The /api route turns this into a 503 with an explanation. */
export class MissingDatabaseError extends Error {
  constructor() { super('DATABASE_URL is not set for this deployment. Add it in the Vercel project settings (Environment Variables) and redeploy.'); }
}

/**
 * The connection for this server instance (PostgreSQL pool or embedded PGlite), opened on the first request. Kept on
 * globalThis so development hot reloads reuse it: the embedded database must only be opened once per process.
 * `wagePlatformDatabase` is where a dev server started before this version kept its database; it is reused if present.
 */
const holder = globalThis as unknown as {
  wagePlatformConnection?: Promise<Connection>;
  wagePlatformDatabase?: Promise<{ kind: Connection['kind']; db: { $client: unknown } }>;
};

function getConnection(): Promise<Connection> {
  holder.wagePlatformConnection ??= (async () => {
    // Serverless hosts have no writable disk for the embedded database: a real database is required there.
    if (process.env.VERCEL && !config.databaseUrl) throw new MissingDatabaseError();
    const earlier = holder.wagePlatformDatabase ? await holder.wagePlatformDatabase.catch(() => undefined) : undefined;
    if (earlier) return { kind: earlier.kind, client: earlier.db.$client } as Connection;
    return openConnection();
  })().catch((error: unknown) => {
    holder.wagePlatformConnection = undefined; // try again on the next request
    throw error;
  });
  return holder.wagePlatformConnection;
}

/**
 * The API is kept in this module only, not on globalThis: when development reloads the server code (routes, access
 * rules, schema), this module is evaluated again and the next request builds the query builder and the API from the
 * new code on the same connection.
 *
 * Development (PGlite, or any database outside production): migrations run each time the API is built, so a migration
 * added while the dev server runs is applied on the next reload, and an empty database gets the sample records.
 * Production: `npm run db:migrate` runs before each Vercel build instead (`vercel-build`).
 */
let api: Promise<Api> | undefined;

export function getApi(): Promise<Api> {
  api ??= getConnection().then(async (connection) => {
    const database = await databaseOn(connection);
    if (database.kind === 'pglite' || !config.production) await prepareDatabase(database);
    return createApi(database);
  }).catch((error: unknown) => {
    api = undefined;
    throw error;
  });
  return api;
}
