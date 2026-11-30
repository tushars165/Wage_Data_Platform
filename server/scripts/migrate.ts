import { openDatabase } from '../src/db/client';
import { prepareDatabase } from '../src/db/migrate';

/**
 * `npm run db:migrate`: applies pending migrations from server/drizzle, and loads the sample records into an empty
 * database. Vercel runs it before each build (`vercel-build`), so a deploy never runs against an older schema.
 */

// On Vercel without a database setting there is nothing to migrate: the embedded database cannot be used there.
// The deployed API answers 503 with an explanation until DATABASE_URL is set (see server/src/runtime.ts).
if (process.env.VERCEL && !process.env.DATABASE_URL) {
  console.warn('DATABASE_URL is not set in this Vercel environment: skipping migrations. Set it under Settings → Environment Variables.');
  process.exit(0);
}

/** Where DATABASE_URL points, without the password, so a failed build log says what was tried. */
function describeTarget(): string {
  try {
    const url = new URL(process.env.DATABASE_URL ?? '');
    return `${url.username || '(no user)'}@${url.hostname}:${url.port || '5432'}${url.pathname}`;
  } catch {
    return 'DATABASE_URL is not a valid postgresql:// address';
  }
}

/** A plain-language hint for the usual connection mistakes. */
function hintFor(error: { code?: string; message?: string }): string {
  const code = error.code ?? '';
  const message = error.message ?? '';
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return 'The host name was not found. Copy the pooler host from Supabase → Connect → Transaction pooler.';
  if (code === 'ECONNREFUSED' || code === 'ETIMEDOUT' || code === 'ENETUNREACH') return 'The database did not answer. Use the pooler host (…pooler.supabase.com, port 6543), not the direct db.<ref>.supabase.co host, which needs IPv6.';
  if (code === '28P01' || /password authentication failed/i.test(message)) return 'The user name or password is wrong. The user is wage_app.<project-ref>; special characters in the password must be URL-encoded.';
  if (code === '3D000') return 'The database name is wrong. Supabase uses /postgres.';
  if (code === '42501') return 'The database user lacks a permission. See "Sharing a database with other apps" in docs/deployment.md.';
  if (/ssl|certificate/i.test(message)) return 'TLS failed. Add ?sslmode=require&uselibpqcompat=true to DATABASE_URL.';
  return 'See docs/deployment.md, section "Database".';
}

try {
  const handle = await openDatabase();
  try {
    const result = await prepareDatabase(handle);
    console.log(`Migrations applied (${handle.kind})${result === 'seeded' ? '; empty database seeded with the sample records' : ''}.`);
  } finally {
    await handle.close();
  }
} catch (thrown) {
  const error = (thrown ?? {}) as { code?: string; message?: string; cause?: { code?: string; message?: string } };
  const cause = error.cause && (error.cause.code || error.cause.message) ? error.cause : error;
  console.error([
    'Database migration failed, so the build was stopped (deploying would run new code against an old database).',
    `  Target: ${describeTarget()}`,
    `  Error:  ${cause.code ? `${cause.code} ` : ''}${(cause.message ?? String(thrown)).split('\n')[0]}`,
    `  Fix:    ${hintFor(cause)}`,
  ].join('\n'));
  process.exit(1);
}
