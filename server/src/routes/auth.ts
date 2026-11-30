import { and, eq, gt, isNull, ne, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { LoginResponse, PasswordTokenInfo } from '../../../src/shared/api/contract';
import { config } from '../config';
import type { Database } from '../db/client';
import { activityLogs, passwordTokens, sessions, users } from '../db/schema';
import { ApiError } from '../errors';
import type { Route } from '../http';
import type { Mailer } from '../mailer';
import { sendPasswordLink } from '../password-links';
import { hashPassword, passwordProblem, verifyPassword } from '../passwords';
import { toEntity } from '../resources';
import { endSession, hashToken, requireUser, sessionToken, startSession } from '../sessions';

const email = z.string().min(3).max(320);
const loginBody = z.strictObject({ email, password: z.string().min(1).max(200) });
const emailBody = z.strictObject({ email });
const setPasswordBody = z.strictObject({ token: z.string().min(20).max(100), password: z.string().min(1).max(200) });
const profileBody = z.strictObject({ name: z.string().trim().min(1, 'Enter your name.').max(120, 'The name must be at most 120 characters.') });
const changePasswordBody = z.strictObject({ currentPassword: z.string().min(1).max(200), newPassword: z.string().min(1).max(200) });

/** Sign-in with hashed passwords and an httpOnly session cookie; password reset and invitation links. */
export function authRoutes(db: Database, mailer: Mailer): Route[] {
  const findByEmail = async (address: string) => (await db.select().from(users).where(sql`lower(${users.email}) = ${address.trim().toLowerCase()}`).limit(1))[0];
  const findToken = async (token: string) => (await db.select().from(passwordTokens)
    .where(and(eq(passwordTokens.tokenHash, hashToken(token)), isNull(passwordTokens.usedAt), gt(passwordTokens.expiresAt, new Date().toISOString()))).limit(1))[0];

  return [
    {
      method: 'POST', path: '/auth/login', rateLimit: { name: 'login', max: config.loginRateLimit },
      async handler(request, reply): Promise<LoginResponse> {
        const body = await request.json(loginBody);
        const row = await findByEmail(body.email);
        // Always verify against some hash, so the response time does not reveal whether the account exists.
        const valid = await verifyPassword(body.password, row?.passwordHash);
        if (!row || !valid || row.active === false) throw new ApiError('invalid-credentials', 'Email or password is incorrect.', { status: 401 });
        await startSession(db, reply, row.id);
        await db.insert(activityLogs).values({ id: `activity-login-${Date.now().toString(36)}-${row.id}`, actorId: row.id, action: 'login', entityType: 'user', entityId: row.id, summary: `${row.name} signed in`, createdAt: new Date().toISOString() });
        return { user: toEntity('users', row) };
      },
    },
    { method: 'GET', path: '/auth/me', handler: async (request) => requireUser(db, request) },
    {
      // Self-service: a user may rename themselves without manage-users. Role, email and data scope are not editable here.
      method: 'PUT', path: '/auth/me',
      async handler(request) {
        const user = await requireUser(db, request);
        const { name } = await request.json(profileBody);
        if (name === user.name) return user;
        const now = new Date().toISOString();
        const [row] = await db.transaction(async (tx) => {
          const updated = await tx.update(users).set({ name }).where(eq(users.id, user.id)).returning();
          await tx.insert(activityLogs).values({ id: `activity-profile-${Date.now()}-${user.id}`, actorId: user.id, action: 'profile-updated', entityType: 'user', entityId: user.id, summary: `${user.name} changed their name to ${name}`, createdAt: now });
          return updated;
        });
        return toEntity('users', row);
      },
    },
    {
      method: 'POST', path: '/auth/change-password', rateLimit: { name: 'change-password', max: 10 },
      async handler(request) {
        const user = await requireUser(db, request);
        const body = await request.json(changePasswordBody);
        const [row] = await db.select({ passwordHash: users.passwordHash }).from(users).where(eq(users.id, user.id)).limit(1);
        if (!(await verifyPassword(body.currentPassword, row?.passwordHash))) throw new ApiError('invalid-credentials', 'The current password is incorrect.', { status: 401 });
        const problem = passwordProblem(body.newPassword);
        if (problem) throw new ApiError('validation', problem, { status: 400 });
        if (body.newPassword === body.currentPassword) throw new ApiError('validation', 'Choose a password different from the current one.', { status: 400 });
        const passwordHash = await hashPassword(body.newPassword);
        const current = hashToken(sessionToken(request) ?? '');
        await db.transaction(async (tx) => {
          await tx.update(users).set({ passwordHash }).where(eq(users.id, user.id));
          // Keep this session; sign out every other device.
          await tx.delete(sessions).where(and(eq(sessions.userId, user.id), ne(sessions.tokenHash, current)));
          await tx.insert(activityLogs).values({ id: `activity-password-${Date.now()}-${user.id}`, actorId: user.id, action: 'password-changed', entityType: 'user', entityId: user.id, summary: `${user.name} changed their password`, createdAt: new Date().toISOString() });
        });
      },
    },
    {
      method: 'POST', path: '/auth/logout',
      async handler(request, reply) { await endSession(db, request, reply); },
    },
    {
      // Same answer whether or not the address has an account, so it cannot be used to find accounts.
      method: 'POST', path: '/auth/forgot-password', rateLimit: { name: 'forgot-password', max: 5 },
      async handler(request) {
        const row = await findByEmail((await request.json(emailBody)).email);
        if (row && row.active !== false) {
          try { await sendPasswordLink(db, mailer, toEntity('users', row), 'reset'); } catch (error) { console.error('Password reset email failed', error); }
        }
      },
    },
    {
      method: 'GET', path: '/auth/password-token', rateLimit: { name: 'password-token', max: 30 },
      async handler(request): Promise<PasswordTokenInfo> {
        const token = request.query('token');
        const record = token ? await findToken(token) : undefined;
        const [user] = record ? await db.select().from(users).where(eq(users.id, record.userId)).limit(1) : [];
        if (!record || !user || user.active === false) throw new ApiError('not-found', 'This link is not valid or has expired.', { status: 404 });
        return { purpose: record.purpose, email: user.email, name: user.name, role: user.role };
      },
    },
    {
      method: 'POST', path: '/auth/set-password', rateLimit: { name: 'set-password', max: 10 },
      async handler(request) {
        const body = await request.json(setPasswordBody);
        const problem = passwordProblem(body.password);
        if (problem) throw new ApiError('validation', problem, { status: 400 });
        const record = await findToken(body.token);
        if (!record) throw new ApiError('not-found', 'This link is not valid or has expired.', { status: 404 });
        const passwordHash = await hashPassword(body.password);
        await db.transaction(async (tx) => {
          await tx.update(users).set({ passwordHash }).where(eq(users.id, record.userId));
          await tx.update(passwordTokens).set({ usedAt: new Date().toISOString() }).where(eq(passwordTokens.tokenHash, record.tokenHash));
          // A new password ends every existing session for the account.
          await tx.delete(sessions).where(eq(sessions.userId, record.userId));
        });
      },
    },
  ];
}
