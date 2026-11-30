# Supplier Wage Data Management Platform

A bilingual (English and Simplified Chinese) application for collecting and reviewing supplier wage data across global supply chains. Suppliers fill in wage reports; organization and partner staff review them, compare them with living-wage benchmarks and track action plans.

## Product areas

- **Supplier Portal:** reporting cycles, wage report drafts and submission, supporting documents, assessment results, reporting history and action plans. A report can be filled from the supplier's own payroll export (.xlsx or .csv, one row per worker: read in the browser, never uploaded, column choices remembered per facility), from the platform's Excel template, or by copying the facility's previous cycle.
- **Organization & Partner Administration:** suppliers and facilities, reporting-cycle assignment, users and role permissions, report review, data-quality checks, benchmarks, methodology and template versions, analytics and activity history.

Wage benchmarks and assessment values in the sample data are illustrative.

## How it is built

One Next.js app serves both the screens and the API, so there is a single deployment and no separate backend host.

```
Browser ──▶ Next.js app (Vercel)
              ├─ /…          the React app (React Router picks the screen)
              └─ /api/v1/…   the API (server/src) ──▶ PostgreSQL (Supabase, `wage` schema)
```

| Folder | What it holds |
|---|---|
| `app/` | Next.js entry points: the catch-all page that loads the React app, and the `/api` route |
| `src/` | The React app: `app/` (routing, session, layouts), `shared/` (types, API client and contract, services), `modules/` (supplier and admin portals), `styles/`, `mock-data/` (sample records used to seed the database) |
| `server/` | The API: routes, access rules, sessions, database schema and migrations, tests |
| `docs/` | [API plan](docs/api-integration-plan.md), [deployment](docs/deployment.md), [data protection](docs/data-protection.md) |

React 19, TypeScript, Next.js, React Router, i18next, React Hook Form, Zod and Recharts in the browser; Drizzle ORM with PostgreSQL (or embedded PGlite in development) on the server.

## Run locally

```bash
npm install
npm run dev          # http://localhost:3000
```

With no `DATABASE_URL`, the API uses an embedded PostgreSQL (PGlite) in `server/.data/pglite` and loads the sample records the first time. Sign in with a sample account, for example `org.admin@example.demo` or `supplier.admin@example.demo` (all in `src/mock-data/users.ts`), and the password `Demo@1234`. Invitation and password-reset emails are written to `server/.data/outbox/`.

To work against Supabase instead, put `DATABASE_URL` in `.env.local` (see `.env.example`).

| Command | What it does |
|---|---|
| `npm run dev` | App and API with hot reload |
| `npm run build` / `npm start` | Production build, and serving it |
| `npm run typecheck` | TypeScript for the app, the API and the tests |
| `npm test` | API tests on an in-memory database |
| `npm run e2e` | Browser tests (Playwright) against a production build |
| `npm run db:generate` | Writes a SQL migration after a change to `server/src/db/schema.ts`. Commit it. |
| `npm run db:migrate` | Applies migrations; an empty database gets the sample records |
| `npm run db:seed` | Replaces all data with the sample records (demo databases only) |
