# API Integration Plan

How the Supplier Wage Data Platform moves from browser-local mock data to a real backend without breaking the working prototype.

**Decisions (2026-11-16):** Node + Fastify + PostgreSQL backend in this repository. The frontend-only rule in `AGENTS.md` is lifted. Mock mode stays the default until Phase 3 is complete.

**Decision (2026-11-17), Phase 9:** the app becomes one Next.js project. The API runs as Next.js route handlers (no separate server to host), the database is Supabase only, and mock mode and offline drafts are removed. Phases 1–8 below describe how the app got here; where they mention mock mode, Fastify, Docker or Render, Phase 9 replaced it.

## Where we start

- All data lives in the browser: seeded from `src/mock-data/`, saved to localStorage by `src/shared/services/records.ts`, documents and offline drafts in IndexedDB (Dexie).
- Every read is **synchronous** (`getRecords(...)`): 146 calls in 31 files. A server answers asynchronously, so screens have to change. That is the bulk of the work (Phase 3).
- Sign-in is simulated in the browser (`src/shared/utils/demo-auth.ts`). Role scoping happens in screens, which is not security.
- Of the 38 Playwright tests, 31 fail on `main` today (they still look for the demo-account cards that were removed from the login page). Fix them before Phase 3, because they are the safety net for the migration.
- All seven phases are done; the open items are listed under each phase.

## The seam

Screens talk to one interface, `ApiClient` (`src/shared/api/contract.ts`), implemented by `http-client.ts` (REST calls to `/api/v1` on the app's own origin). Until Phase 9 a second adapter, `mock-client.ts`, served browser-local data.

The server implements the same contract, and entity shapes come from `src/shared/types`, which the server imports too.

### REST contract (v1)

The source of truth is `src/shared/api/contract.ts`.

| Method | Path | Body | Response |
|---|---|---|---|
| POST | `/auth/login` | `{ email, password }` | `{ user }`, and sets the httpOnly session cookie |
| POST | `/auth/logout` | | 204 |
| GET | `/auth/me` | | `User` |
| PUT | `/auth/me` | `{ name }` | `User`: the caller's own display name (profile page) |
| POST | `/auth/change-password` | `{ currentPassword, newPassword }` | 204; ends the user's other sessions |
| POST | `/auth/forgot-password` | `{ email }` | 204, always |
| GET | `/auth/password-token?token=` | | `{ purpose, email, name, role }` |
| POST | `/auth/set-password` | `{ token, password }` | 204 |
| GET | `/records` | | `{ records: { [collection]: Entity[] }, rolePermissions }`: everything the caller may see |
| GET | `/{resource}` | | `{ items: Entity[] }`, filtered to what the caller may see |
| GET | `/{resource}/{id}` | | `Entity` |
| PUT | `/{resource}/{id}` | `Entity`, optional `If-Match` | `Entity` as stored (create or replace, client-chosen stable ID) |
| DELETE | `/{resource}/{id}` | optional `If-Match` | 204 |
| GET / PUT | `/role-permissions`, `/role-permissions/{role}` | `{ permissions }` | overrides / 204 |
| PUT / GET | `/supporting-documents/{id}/file` | raw bytes | 204 / raw bytes |
| POST | `/demo/reset` | | 204 (demo builds only) |

Resources: `organizations`, `partners`, `suppliers`, `facilities`, `users`, `reporting-cycles`, `reporting-assignments`, `wage-reports`, `wage-assessments`, `regional-benchmarks`, `supporting-documents`, `activity-logs`, `methodology-versions`, `template-versions`.

Every state-changing request sends the `x-wage-platform: 1` header. Errors return `{ code, message, details? }`. Codes: `invalid-credentials`, `unauthorized`, `forbidden`, `not-found`, `conflict`, `validation`, `rate-limited`, `server`. The client adds `network` and `timeout`. A 401 `unauthorized` signs the user out.

Stable string IDs (`sup-001`, `fac-001`, `cycle-2026-01`) are kept end to end. The database uses them as primary keys.

---

## Phase 1: Frontend API layer ✅ done

- `src/shared/api/`: contract, mock adapter, HTTP adapter (timeout, error mapping, bearer token, 401 handling), `getApiClient()` chosen by env, and the `useApiQuery` hook for async reads.
- `VITE_DATA_SOURCE` / `VITE_API_BASE_URL` typed in `src/vite-env.d.ts`, documented in `.env.example`.
- Login and logout go through the client. The token is stored under `wage-platform:api-token`.
- Verified: `npm run build` passes, the HTTP adapter passes 13 fake-server checks (URLs, ID encoding, auth header, 204, error bodies, non-JSON, contract violations, network failure, timeout), and mock sign-in works in the browser with both error messages.

**Exit:** the app behaves exactly as before in mock mode.

## Phase 2: Backend scaffold and read endpoints ✅ done (except tests)

- `server/`: Fastify 5 + TypeScript strict, Drizzle ORM. Database is **PGlite** (embedded PostgreSQL, no install) by default, or real PostgreSQL through `DATABASE_URL`. `server/docker-compose.yml` provides PostgreSQL 16.
- Schema: 14 tables plus `sessions`, with foreign keys and indexes. The initial migration is `server/drizzle/0000_initial.sql`. Nested arrays are `jsonb`, money is `numeric(14,2)`, and dates stay ISO text for now (the seed data mixes date-only and full timestamps).
- A compile-time check fails the server type-check if any table stops accepting its entity type from `src/shared/types`.
- The server seeds itself from `src/mock-data/` with the **same IDs** on first start. `npm run server:seed` resets it.
- Endpoints: `GET /health`, `POST /auth/login`, `GET /auth/me`, `POST /auth/logout`, and `GET` list and item for all 14 resources. Errors follow the contract.
- **Simulated sign-in** was pulled forward from Phase 4 so `http` mode can be used at all: shared demo password, opaque bearer tokens stored as SHA-256 hashes, 12-hour expiry. Login errors do not reveal which emails exist.
- `CollectionTypes` moved to `src/shared/types` so the contract no longer depends on the browser mock repository.
- Vite proxies `/api` to the server in dev and preview. Root scripts: `server:install`, `server:dev`, `server:seed`, `dev:http`.
- Used separate `server/package.json` scripts called with `npm --prefix`, not npm workspaces, so the frontend install is unchanged.

**Verified:** all 14 collections from the API deep-equal the mock seeds, plus checks for auth errors, validation, 404s, CORS and logout. The browser signs in and out through the Vite proxy against the live server.

**Deferred at the owner's request:** fixing the 31 failing e2e tests (started; saved in `git stash` as "e2e: sign in through the form") and a committed contract test suite that runs against both adapters.

## Phase 3: Screens read and save through the API ✅ done (except tests)

**Approach, changed from the original plan.** Screens, module services and the methodology and measures registries call `getRecords()` synchronously in 146 places, and the module code belongs to Developers A and B. Rewriting them all as async would touch every module. Instead the change sits in the foundation, behind the same functions:

- `src/shared/services/records.ts` is now a switch (the file kept its name so existing imports still work):
  - **Mock mode:** `local-records.ts`, the old localStorage code, unchanged.
  - **API mode:** `remote-records.ts`. After sign-in, all 14 collections are loaded from the API in parallel and kept in memory, so `getRecords()` stays synchronous. The data set is about 140 records.
- **Saves:** `saveRecords`, `upsertRecord` and `removeRecord` update memory at once, then send only the changed records (`PUT`) and removed ones (`DELETE`), one request at a time, in order. If a save fails, the collection is reloaded from the server, or rolled back if the server cannot be reached, so the screen never keeps an unsaved change.
- **`SessionProvider`:** shows a loader until the data is in after a reload, with a Retry / Sign out screen if loading fails. It reloads the data when the tab becomes visible again after 30 seconds (to pick up other people's changes), warns before closing the tab while saves are pending, and signs out when the server rejects the token.
- **Login form:** loads the data before entering the portal.
- **`SyncStatus`:** a top-bar indicator ("Saving…", "All changes saved", or the error with a dismiss button). API mode only.
- **Reset demo data:** in API mode it calls `POST /demo/reset`.
- **Pulled forward from Phase 5 (owner's decision):** basic `PUT` and `DELETE` on the server. Database constraint errors map to contract errors: missing field or wrong type → 400, unknown parent, child records or duplicate email → 409. Unknown fields and an id mismatch with the URL → 400. Still Phase 5: field validation beyond the database, workflow rules, server-side assessments and activity logs, and stale-save detection (the last save wins).
- **Demo reset:** `POST /demo/reset` restores the sample data and keeps the caller signed in. Turn it off with `ALLOW_DEMO_RESET=false`.

**Still browser-only in API mode:** offline drafts and uploaded document files (IndexedDB, Phase 6), and role-permission overrides from the Roles page (localStorage).

**Verified:**
- Server: 20 checks for saving, deleting, error mapping and demo reset; the 26 read checks still pass.
- Browser, mock mode (production build): 66/66 checks.
- Browser, API mode (server names marked "[API]"): 78/78 checks. All 35 role pages show the server's data. A supplier added in one browser appears for another user in another browser. The sign-in activity log is shared. A revoked session goes back to login. Reset demo data keeps you signed in.
- A supplier's report draft (nested worker categories, wage components and measure answers) is saved to the server.
- With the server stopped, a save shows "A change was not saved — The server is not responding…" and the unsaved row is rolled back.

## Phase 4: Real authentication and server-side authorization ✅ done

- **Passwords:** stored as scrypt hashes (Node's built-in crypto: N=2^15, r=8, p=1). The hash never leaves the server. Sample accounts get the demo password only when `SEED_DEMO_PASSWORDS` is on (default in development, off in production).
- **Sessions:** a random 256-bit token in an **httpOnly** cookie (`wp_session`, `SameSite=Lax`, `Secure` in production, path `/api`), stored as a SHA-256 hash with a 12-hour expiry. The page can no longer read any token; the old localStorage token is removed on start.
- **CSRF:** every state-changing request must send the `x-wage-platform` header. Browsers cannot add it to cross-site requests without a CORS preflight, which only allowed origins pass.
- **Rate limits:** sign-in 10 per minute per IP, password requests 5–10 per minute, everything else `API_RATE_LIMIT` (1,200 per minute).
- **Invitations and resets:** creating a user emails an invitation link; "Forgot password" emails a reset link. Links are one-time, expire after 24 hours and are stored as hashes. Setting a password ends the user's other sessions. Email goes to `server/.data/outbox` and the log by default, or over SMTP (`MAIL_DRIVER=smtp`). The sign-in, forgot-password and set-password pages use these in API mode; mock mode keeps the simulated pages.
- **Authorization:** every list, read and write is checked on the server. Visibility uses **the app's own scope functions** (`getAdminScope`, `scopedActivities`, `accessibleUserScope`, `getSupplierFacilityIds`), run against a database snapshot through the new `withRecordSource()` hook in `mock-repository.ts`, so the API and the screens apply identical rules. Writes check the role's permissions and the record's scope (before and after the change); partner admins cannot grant organization roles.
- **Role permissions:** the Roles page now saves to the server (`/role-permissions`). Only organization admins can change them, the organization-admin role always keeps `manage-users`, and changes apply to the API at once.
- `GET /auth/me` decides who is signed in after a reload; browser storage no longer does.

## Phase 5: Validation and business workflows ✅ done

- **Validation:** shared Zod schemas for all 14 record types (`src/shared/schemas/entities.ts`). The server rejects invalid saves with readable reasons. A compile-time check fails the build if a schema and its TypeScript type drift apart, and a test checks that every seed record passes.
- **Stale saves:** each update sends `If-Match` with the version it replaces (a hash of the record, `src/shared/api/record-version.ts`, computed the same way in the browser and on the server). If someone else saved in the meantime, the server answers 409, the save is not applied, and the latest data is shown.
- **Report workflow:** only the supplier edits its reports, only as `draft` or `submitted`; a submitted report is locked; the server sets the submission time.
- **Server-side assessments:** when a report is submitted, the server calculates the assessment with **the same shared methodology code** (`server/src/assessments.ts`), and replaces any numbers the browser sends. A test checks that the result equals the app's own `computeAssessment`.
- **Immutability:** published methodology and template versions cannot be changed or deleted. The activity log is append-only: people add entries only for themselves, the server sets the time, and nothing is edited or deleted.
- The browser keeps what the server stored after each save, so server-filled fields show at once.
- **Changed from the plan:** no separate `/submit` or `/return` endpoints. The rules are enforced on the ordinary `PUT`, so screens did not change. There is no admin "return report" action in the app, so admins cannot change reports.

## Phase 6: Documents and offline sync ✅ done

- **Files:** `PUT /supporting-documents/{id}/file` (raw bytes, up to 10 MB; the type and size must match the record) and `GET …/file`. Only the supplier uploads, and only before submission; anyone who can see the report can download. Files are served with `Content-Security-Policy: sandbox` and shown inline only when they are PDF or image files.
- **Storage:** behind a `FileStorage` interface (`server/src/storage.ts`): in PostgreSQL (`wage.document_files`, the default, so the API needs no disk) or on disk (`FILE_STORAGE=disk`, `FILES_DIR`). Deleting a document deletes its file. Documents may be attached before the report's first save, so that database link was replaced by a server check.
- **In the app (API mode):** uploads go to the server after their record, and previews download from the server when the file is not on this device, so admins and other browsers can open them.
- **Offline drafts:** saved on the device while offline. Back online, the supplier portal sends them as report saves. A draft older than the server's version (or for a submitted report) is not sent and stays on the device.
- **Not done:** an object-storage (S3, Azure Blob, GCS) driver. It needs a provider decision and credentials; the interface is ready (see docs/deployment.md).

## Phase 7: Production readiness ✅ done (except a load test)

- **Security headers:** `@fastify/helmet` with a strict content policy for a JSON API, HSTS when cookies are secure, `X-Request-Id` on every response, cookies redacted from logs, `TRUST_PROXY` for load balancers, and production defaults that turn off demo seeding and demo reset.
- **Fewer requests:** `GET /records` loads everything the app needs in one request. Page loads went from 15 requests (and 15 database snapshots) to one; the browser check had been tripping the rate limit.
- **Build and Docker:** `npm --prefix server run build` makes one bundled file (`dist/index.mjs`), and `server/Dockerfile` builds a small image with a health check.
- **Tests and CI:** `server/test/` has 19 tests covering sign-in, password links, rate limits, CSRF, scope, permissions, validation, stale saves, the report workflow, server assessments, immutability, documents and demo reset. `.github/workflows/ci.yml` type-checks and builds the app (both modes), runs the API tests, builds the server, and migrates and seeds a real PostgreSQL 16.
- **Docs:** docs/deployment.md (hosting, settings, first admin, backups, monitoring) and docs/data-protection.md (data held, protections, decisions needed).
- **Not done:** a load test, which needs a staging environment; real backups and monitoring, set up at the hosting provider; and fixing the Playwright suite (paused at the owner's request, saved in `git stash`).

## Phase 8: Review, quality, notifications and action plans ✅ done

- **Review workflow (M8):** a new `approved` status and a `review-reports` permission (organization admin, organization support, partner admin by default). A reviewer approves a submitted report or returns it with a required comment (`reviewComment`, `reviewedBy`, `reviewedAt` on the report). A returned report stays `returned` while the supplier corrects it, then is submitted and assessed again. The server lets a review change only those fields and records who reviewed and when; approved reports are final. Shared rules: `src/shared/utils/report-status.ts`.
- **Data quality checks (M6):** `src/shared/quality` runs plain rules on a report (no workers, net above gross, high deductions or overtime, unusual hours, far from the benchmark, large change since the last report, missing documents). Errors stop submission; warnings are shown to the supplier and the reviewer.
- **Notifications (M21):** worked out from the records for each user (`src/shared/notifications`): reports to review, returned and approved reports, deadlines, overdue action-plan steps. Read state is a per-browser preference; nothing extra is stored on the server.
- **Gap cost and action plans (M16, M17):** cost to close each facility's gap (gap per worker × workers × 12, per currency) and a new `actionPlans` collection (`/api/v1/action-plans`). Suppliers edit plans for their permitted facilities; staff with `support-suppliers` for facilities in their scope. Pages: `/admin/action-plans`, `/supplier/action-plans`.
- **Migration:** `server/drizzle/0002_review_and_action_plans.sql` (new table, three nullable report columns).

## Phase 9: One Next.js app ✅ done

- **One deployment.** `app/[[...slug]]/page.tsx` loads the existing React app (React Router still picks the screen, so no screen changed); `app/api/[...path]/route.ts` hands every `/api` request to `server/src/api.ts`. Vite, Docker, `render.yaml`, `vercel.json` rewrites and the keep-awake workflow are gone.
- **Fastify replaced by a small router** (`server/src/api.ts`, `server/src/http.ts`): the same routes, rules, error bodies, CSRF check, request ids and security headers. Route files are now lists of `{ method, path, handler }`. Tests call the API function directly.
- **Serverless changes:** a small connection pool per instance (`DATABASE_POOL_MAX`) and the Supabase transaction pooler; sign-in and password-link rate limits counted in the database (`wage.rate_limits`, migration `0003_rate_limits.sql`) because instances share no memory; documents always in the database (the disk driver is gone); emails logged when SMTP is not set. Migrations run before each Vercel build (`vercel-build`).
- **Removed:** mock mode (`mock-client.ts`, `local-records.ts`, simulated sign-in), offline drafts and their sync (IndexedDB, the service worker, `SupplierAutoSync`), and per-mode branches in screens. `src/mock-data` stays as the seed for new databases. The records facade is now `src/shared/services/records.ts` (was `mock-repository.ts`).
- **Dropped:** the general per-address API limit (1,200 requests a minute), CORS settings (the app and API share an origin) and `TRUST_PROXY` (Vercel sets the client address).
- **Contacts on the server:** supplier and facility contact details (`contactName`, `contactEmail`, `contactPhone`), which were kept only in the admin's browser, are now optional fields on the records (migration `0004_contact_details.sql`). Contacts saved in a browser before this change are not carried over.
- **Open:** Vercel's 4.5 MB request limit is below the 10 MB document limit (see docs/deployment.md).

## Phase 10: Living-wage comparison and less manual work ✅ done

- **Take-home comparison:** methodology versions now say which wage is compared: `take-home` (net pay, after tax, social security and other deductions) or `gross`, and whether overtime pay is left out (`wageBasis`, `excludeOvertime`; migration `0005`). Built-in version **2.0.0** compares take-home pay for standard hours (net pay without overtime) plus in-kind benefits up to 25% of the benchmark, and is the current version, so new submissions use it. Results already saved keep the version they were made with (1.0.0 and 1.1.0 compared gross pay including overtime). Admins can publish other combinations on the Methodology page. Still illustrative until the partner confirms the rules.
- **Automatic assessments:** when a benchmark is saved, the server assesses every submitted or approved report that had none because no benchmark applied, and logs it. Saved assessments are never changed.
- **Deadline reminders:** a daily Vercel Cron job (`/api/cron/reminders`, `CRON_SECRET`) emails supplier users about reports due within 7 days, overdue (weekly) or returned for corrections; `wage.reminder_log` (migration `0006`) prevents repeats.
- **Report filling:** suppliers can import their own payroll export (read in the browser, per-category monthly averages) or copy the previous cycle (supplier portal).

## Risks

- **Async migration size.** 146 call sites. Mitigation: area-by-area migration behind the same interface, with mock mode as the fallback.
- **Mock and server drift.** Mitigation: shared types, shared schemas with a compile-time check, and shared scope and assessment code.
- **Weak e2e coverage today.** Mitigation: fix the 31 failing tests before Phase 3.
