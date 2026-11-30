# Deployment

The Wage Data Platform is one Next.js app: the screens and the API (`/api`) are deployed together. Data lives in PostgreSQL; the current setup uses the `wage` schema of a Supabase project.

```
Browser ──https──▶ Vercel (Next.js: pages and /api functions) ──▶ Supabase PostgreSQL (`wage` schema): records and document files
                                                    └──▶ SMTP (invitations, password resets)
```

## Free deployment: Vercel + Supabase

No domain and no paid plan needed.

1. Vercel → Add New → Project → import this repository. Vercel detects Next.js. Leave the build settings as they are: the `vercel-build` script in `package.json` applies database migrations, then builds.
2. Environment variables (Production, and Preview if previews should work):
   - `DATABASE_URL`: the Supabase **transaction pooler** address for `wage_app` (see below).
   - For a demo deployment with the sample accounts: `SEED_DEMO_PASSWORDS=true` and `ALLOW_DEMO_RESET=true`. Remove both before loading real supplier data.
   - `CRON_SECRET`: a long random value. It turns on the daily deadline reminders (see "Scheduled jobs").
   - Optional: `APP_URL` (defaults to the Vercel production address), `MAIL_DRIVER=smtp` with `SMTP_URL` and `MAIL_FROM`. Reminders and invitations are only emailed once SMTP is set.
3. Deploy. Open `https://<project>.vercel.app/api/health`: it should answer `{"status":"ok","database":"postgres"}`. Then sign in with a sample account and `Demo@1234`.

An empty database gets the sample records during the first build. `npm run db:seed` (with `DATABASE_URL` set) resets a demo database to them.

**Limits of the free setup:** without SMTP, emails only go to the Vercel function log; Supabase's free database holds 500 MB, documents included; free Supabase projects pause after a week without activity. Vercel's free plan limits request bodies to 4.5 MB, so supporting documents larger than that need a paid plan or an object store (see "Not included yet").

## 1. Database

Migrations (`server/drizzle/*.sql`) run before every Vercel build (`npm run db:migrate`). To run them by hand: `DATABASE_URL=... npm run db:migrate`.

Load the sample data **only for a demo environment**: `DATABASE_URL=... npm run db:seed`. That command replaces every record.

**Backups:** turn on the provider's automated daily backups with point-in-time recovery (at least 7 days), and test a restore into a scratch database before going live. Migrations only move forward; to undo one, restore the backup taken before the deploy.

### Sharing a database with other apps (Supabase)

Every table lives in its own `wage` schema, and the API connects as a restricted login that owns only that schema. That is how the development setup shares the Supabase project "General" (eu-west-3) with another app. Run as the project's `postgres` user (SQL editor or Management API):

```sql
create role wage_app with login password '<random password>' noinherit nocreatedb nocreaterole connection limit 20;
grant wage_app to postgres;                 -- needed only to create the schema owned by wage_app
create schema wage authorization wage_app;
revoke all on schema wage from public;
revoke wage_app from postgres;
grant create on database postgres to wage_app;   -- the migration runner checks this even though the schema exists
alter role wage_app set search_path = wage;
alter role wage_app set statement_timeout = '30s';
```

Then set `DATABASE_URL=postgresql://wage_app.<project-ref>:<password>@<pooler-host>:6543/postgres?sslmode=require&uselibpqcompat=true`. On Vercel use the **transaction** pooler on port 6543 (Connect → Transaction pooler): each serverless instance opens its own small pool, and the transaction pooler shares a few database connections between all of them. The session pooler (port 5432) is fine for local development.

Result:
- `wage_app` cannot read or change the other app's tables.
- The `wage` schema is not exposed through Supabase's REST API, and the `anon` and `authenticated` roles have no access to it.
- The other app's tables are untouched by migrations, seeding and demo reset.

## 2. Settings

All settings are in `.env.example`.

| Setting | Production value |
|---|---|
| `DATABASE_URL` | Supabase transaction pooler for `wage_app`, or any PostgreSQL 16 with `?sslmode=require` |
| `DATABASE_POOL_MAX` | Connections per server instance (default 3) |
| `APP_URL` | The app's address, used in emailed links (defaults to the Vercel production address) |
| `COOKIE_SECURE` | `true` (the default in production) |
| `MAIL_DRIVER` / `SMTP_URL` / `MAIL_FROM` | `smtp`, and your provider's SMTP address |
| `LOGIN_RATE_LIMIT` | Sign-in attempts per address per minute (default 10) |
| `CRON_SECRET` | Random secret for `/api/cron/*`. Unset: scheduled jobs refuse to run. |
| `SEED_DEMO_PASSWORDS`, `ALLOW_DEMO_RESET` | Leave unset (they are off in production) |

- **Health check:** `GET /api/health` answers 200 when the database is reachable.
- **Logs:** JSON lines in the Vercel function log. Every API response carries an `X-Request-Id` that also appears in error log lines.
- **Rate limits:** sign-in and password-link requests are counted per address in `wage.rate_limits`, so the limits hold across serverless instances. Vercel's firewall covers general request floods.

## Scheduled jobs

`vercel.json` runs `GET /api/cron/reminders` every day at 07:00 UTC (on Vercel's free plan the exact minute within that hour varies). Vercel sends `Authorization: Bearer <CRON_SECRET>`; without the secret the endpoint answers 403.

The job emails each supplier user one list, in English and Chinese, of their reports in open cycles that are:
- due within 7 days and not submitted (once);
- past the due date and not submitted (once a week);
- returned by a reviewer for corrections (once per return).

What was sent is kept in `wage.reminder_log`, so a reminder is never repeated, and a failed email is retried the next day. To run it by hand: `curl -H "Authorization: Bearer $CRON_SECRET" https://<app>/api/cron/reminders`.

## 3. First organization admin

Production does not seed sample accounts. Create the first organization admin directly in the database, then send that person a password link:

```sql
INSERT INTO wage.organizations (id, name, country) VALUES ('org-001', 'Your Organization', 'United Kingdom');
INSERT INTO wage.users (id, name, email, role, organization_id, permitted_facility_ids, active)
VALUES ('user-admin-001', 'First Admin', 'admin@example.org', 'organization-admin', 'org-001', '{}', true);
```

Then use "Forgot password" on the sign-in page with that email address. Everyone else is invited from the Users page.

## 4. Monitoring

- Uptime check on `GET /api/health` from outside.
- Alerts on HTTP 5xx rates and slow responses (Vercel Observability or a log drain).
- Watch the database's storage, connections and backup status in the Supabase console.

## Not included yet

- **Object storage for documents.** Documents are stored in PostgreSQL behind the `FileStorage` interface (`server/src/storage.ts`). Once they add up to gigabytes, or files need to exceed Vercel's 4.5 MB request limit, add a Supabase Storage or S3 driver that implements the same three methods (uploads would then go straight to the store with a signed URL).
- **Load test.** Run one against the busiest expected period (report submission deadlines) before launch. Each request loads the shared data into memory to apply the access rules, which suits the current size (hundreds of records). For tens of thousands of records, move those rules into SQL (see `server/src/access.ts`).
