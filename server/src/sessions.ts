import { createHash, randomBytes } from 'node:crypto';
import { and, eq, gt, lt } from 'drizzle-orm';
import type { User } from '../../src/shared/types';
import { config } from './config';
import type { Database } from './db/client';
import { sessions, users } from './db/schema';
import { ApiError } from './errors';
import type { ApiReply, ApiRequest } from './http';
import { toEntity } from './resources';

/**
 * Sign-in sessions. The token is a random 256-bit value in an httpOnly cookie (scripts in the page cannot read it);
 * the database stores only its SHA-256 hash. Sessions expire after SESSION_TTL_HOURS and end at sign-out or when
 * the user's password is set.
 */
export const SESSION_COOKIE = 'wp_session';
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
export const newToken = () => randomBytes(32).toString('base64url');

export async function startSession(db: Database, reply: ApiReply, userId: string): Promise<void> {
  const token = newToken();
  const now = new Date();
  const expires = new Date(now.getTime() + config.sessionTtlMs);
  await db.delete(sessions).where(lt(sessions.expiresAt, now.toISOString()));
  await db.insert(sessions).values({ tokenHash: hashToken(token), userId, createdAt: now.toISOString(), expiresAt: expires.toISOString() });
  reply.setCookie(SESSION_COOKIE, token, {
    httpOnly: true, secure: config.cookieSecure, sameSite: 'lax', path: '/api', expires,
  });
}

export function sessionToken(request: ApiRequest): string | null {
  const token = request.cookie(SESSION_COOKIE);
  return token && /^[A-Za-z0-9_-]{20,100}$/.test(token) ? token : null;
}

export async function endSession(db: Database, request: ApiRequest, reply: ApiReply): Promise<void> {
  const token = sessionToken(request);
  if (token) await db.delete(sessions).where(eq(sessions.tokenHash, hashToken(token)));
  reply.clearCookie(SESSION_COOKIE, { path: '/api' });
}

/** The signed-in, active user for this request, or a 401 `unauthorized`. */
export async function requireUser(db: Database, request: ApiRequest): Promise<User> {
  const token = sessionToken(request);
  if (!token) throw new ApiError('unauthorized', 'Sign in to use the API.', { status: 401 });
  const [row] = await db.select({ user: users }).from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.tokenHash, hashToken(token)), gt(sessions.expiresAt, new Date().toISOString())))
    .limit(1);
  if (!row || row.user.active === false) throw new ApiError('unauthorized', 'Your session has ended. Sign in again.', { status: 401 });
  return toEntity('users', row.user);
}
