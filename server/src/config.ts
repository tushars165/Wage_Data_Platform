import { existsSync } from 'node:fs';
import { join } from 'node:path';

/** Server settings from the environment. See .env.example. Next.js loads .env and .env.local from the project root. */
const int = (value: string | undefined, fallback: number) => {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};
const flag = (value: string | undefined, fallback: boolean) => (value === undefined || value === '' ? fallback : value === 'true');

/** Commands, tests and `next dev` all run from the project root. */
const serverRoot = join(process.cwd(), 'server');
const production = process.env.NODE_ENV === 'production';
const vercelUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL ?? process.env.VERCEL_URL;

export const config = {
  production,
  /** Unset means embedded PGlite in `pgliteDir` (`memory://` keeps it in memory, for tests). */
  databaseUrl: process.env.DATABASE_URL || null,
  pgliteDir: process.env.PGLITE_DIR ?? join(serverRoot, '.data', 'pglite'),
  migrationsDir: process.env.MIGRATIONS_DIR ?? [join(serverRoot, 'drizzle')].find((dir) => existsSync(dir)) ?? join(serverRoot, 'drizzle'),
  /** The app's address, used in emailed links. On Vercel it defaults to the production address. */
  appUrl: (process.env.APP_URL ?? (vercelUrl ? `https://${vercelUrl}` : 'http://localhost:3000')).replace(/\/+$/, ''),
  /** Session cookie: `Secure` (https only). On by default in production. */
  cookieSecure: flag(process.env.COOKIE_SECURE, production),
  sessionTtlMs: int(process.env.SESSION_TTL_HOURS, 12) * 60 * 60 * 1000,
  passwordLinkTtlMs: int(process.env.PASSWORD_LINK_TTL_HOURS, 24) * 60 * 60 * 1000,
  /** Seeded sample users get DEMO_PASSWORD. Off in production unless asked for. */
  seedDemoPasswords: flag(process.env.SEED_DEMO_PASSWORDS, !production),
  demoPassword: process.env.DEMO_PASSWORD ?? 'Demo@1234',
  /** `POST /api/v1/demo/reset` restores the sample data. Off in production unless asked for. */
  allowDemoReset: flag(process.env.ALLOW_DEMO_RESET, !production),
  /** Email: `log` writes messages to the server log (and `server/.data/outbox` in development); `smtp` sends them via SMTP_URL. */
  mailDriver: (process.env.MAIL_DRIVER ?? (process.env.SMTP_URL ? 'smtp' : 'log')) as 'log' | 'smtp',
  smtpUrl: process.env.SMTP_URL ?? '',
  mailFrom: process.env.MAIL_FROM ?? 'Wage Data Platform <no-reply@localhost>',
  outboxDir: process.env.OUTBOX_DIR ?? join(serverRoot, '.data', 'outbox'),
  /** Shared secret for scheduled jobs (/api/cron/*). Vercel Cron sends it as `Authorization: Bearer <secret>`. Unset: the jobs refuse to run. */
  cronSecret: process.env.CRON_SECRET ?? '',
  /** Sign-in attempts allowed per IP address per minute. */
  loginRateLimit: int(process.env.LOGIN_RATE_LIMIT, 10),
} as const;

if (config.mailDriver === 'smtp' && !config.smtpUrl) throw new Error('MAIL_DRIVER=smtp needs SMTP_URL.');
