import { and, eq, isNull } from 'drizzle-orm';
import type { User } from '../../src/shared/types';
import { config } from './config';
import type { Database } from './db/client';
import { passwordTokens } from './db/schema';
import type { Mailer } from './mailer';
import { hashToken, newToken } from './sessions';

/**
 * One-time links for setting a password: an invitation for a new user, or a reset. The link carries a random token;
 * the database keeps its hash, the purpose and an expiry (PASSWORD_LINK_TTL_HOURS). A new link replaces older unused
 * links of the same purpose.
 */
export async function sendPasswordLink(db: Database, mailer: Mailer, user: User, purpose: 'reset' | 'invite'): Promise<void> {
  const token = newToken();
  const now = new Date();
  await db.delete(passwordTokens).where(and(eq(passwordTokens.userId, user.id), eq(passwordTokens.purpose, purpose), isNull(passwordTokens.usedAt)));
  await db.insert(passwordTokens).values({
    tokenHash: hashToken(token), userId: user.id, purpose, createdAt: now.toISOString(), expiresAt: new Date(now.getTime() + config.passwordLinkTtlMs).toISOString(),
  });
  const hours = Math.round(config.passwordLinkTtlMs / 3_600_000);
  const link = `${config.appUrl}/${purpose === 'invite' ? 'accept-invite' : 'reset-password'}?token=${token}`;
  await mailer.send(purpose === 'invite'
    ? { to: user.email, subject: 'You are invited to the Wage Data Platform', text: `Hello ${user.name},\n\nAn account has been created for you. Choose your password here:\n\n${link}\n\nThe link works once and expires in ${hours} hours.` }
    : { to: user.email, subject: 'Reset your Wage Data Platform password', text: `Hello ${user.name},\n\nSomeone asked to reset the password for this account. If it was you, choose a new password here:\n\n${link}\n\nThe link works once and expires in ${hours} hours. If you did not ask for this, you can ignore this email.` });
}
