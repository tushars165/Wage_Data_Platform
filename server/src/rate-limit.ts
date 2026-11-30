import { lt, sql } from 'drizzle-orm';
import type { Database } from './db/client';
import { rateLimits } from './db/schema';
import { ApiError } from './errors';

/**
 * Counts a request against a per-minute limit for one client and refuses it with 429 above `max`. The count is
 * kept in the database (`wage.rate_limits`) because serverless instances share no memory. Old rows are removed now
 * and then.
 */
export async function checkRateLimit(db: Database, name: string, client: string, max: number): Promise<void> {
  const minute = Math.floor(Date.now() / 60_000);
  const key = `${name}:${client}:${minute}`;
  const [row] = await db.insert(rateLimits).values({ key, count: 1, expiresAt: new Date((minute + 2) * 60_000).toISOString() })
    .onConflictDoUpdate({ target: rateLimits.key, set: { count: sql`${rateLimits.count} + 1` } })
    .returning({ count: rateLimits.count });
  if (Math.random() < 0.05) await db.delete(rateLimits).where(lt(rateLimits.expiresAt, new Date().toISOString()));
  if ((row?.count ?? 0) > max) throw new ApiError('rate-limited', 'Too many requests. Wait a minute and try again.', { status: 429 });
}
