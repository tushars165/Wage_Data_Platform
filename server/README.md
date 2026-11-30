# API

The v1 API from `../src/shared/api/contract.ts`, served by the Next.js app at `/api` (`../app/api/[...path]/route.ts`). How to run it is in the [README](../README.md); production setup is in [docs/deployment.md](../docs/deployment.md).

## Layout

| File | Purpose |
|---|---|
| `src/api.ts` | Turns a `Request` into a `Response`: matches the route, checks the CSRF header and rate limits, sends errors in the contract's format, adds security headers |
| `src/runtime.ts` | Opens the database once per server instance (and in development migrates and seeds it) |
| `src/routes/*.ts` | The endpoints, as lists of `{ method, path, handler }` |
| `src/access.ts` | Who may see and change what. It runs the same functions the screens use. |
| `src/sessions.ts`, `src/passwords.ts`, `src/password-links.ts` | Sign-in sessions (httpOnly cookie), password hashing, invitation and reset links |
| `src/rate-limit.ts` | Per-minute limits for sign-in and password links, counted in the database |
| `src/storage.ts` | Supporting-document files (stored in `wage.document_files`) |
| `src/db/schema.ts`, `drizzle/` | Tables and their SQL migrations |
| `scripts/` | `npm run db:migrate` and `npm run db:seed` |
| `test/` | API tests: they call the API function directly on an in-memory database |

A handler returns a value (sent as JSON), nothing (204), or a Buffer (raw bytes), and throws `ApiError` for anything else. To add an endpoint, add it to a route file, list it in `src/shared/api/contract.ts` and the HTTP client, and add a test.

## Database

- **No `DATABASE_URL`:** embedded PostgreSQL (PGlite) in `server/.data/pglite`. Delete the folder to start fresh.
- **Supabase:** `DATABASE_URL` points at the `wage` schema through the restricted `wage_app` login. See "Sharing a database with other apps" in `docs/deployment.md`.
- All tables, and the migration history, live in the `wage` schema. Record shapes change in three places together: `src/shared/types`, `src/shared/schemas/entities.ts` and `server/src/db/schema.ts` with a new migration.

## Endpoints

All under `/api/v1` except the health check. Every request that changes something must send `x-wage-platform: 1`.

| Method | Path | Notes |
|---|---|---|
| GET | `/api/health` | Database reachability |
| POST | `/auth/login` | Sets the session cookie. 10 attempts per minute per address. |
| GET | `/auth/me` | The signed-in user |
| PUT | `/auth/me` | `{ name }`: the user changes their own display name |
| POST | `/auth/change-password` | `{ currentPassword, newPassword }`. Ends the user's other sessions. 10 per minute per address. |
| POST | `/auth/logout` | |
| POST | `/auth/forgot-password` | Always 204 |
| GET | `/auth/password-token?token=` | What a password link is for |
| POST | `/auth/set-password` | Ends the user's other sessions |
| GET | `/records` | Every collection the caller may see, in one response |
| GET | `/{resource}`, `/{resource}/{id}` | |
| PUT | `/{resource}/{id}` | Create or replace. `If-Match` for conflict checks. |
| DELETE | `/{resource}/{id}` | |
| GET / PUT | `/role-permissions`, `/role-permissions/{role}` | Changing them needs an organization admin |
| PUT / GET | `/supporting-documents/{id}/file` | Raw bytes, at most 10 MB |
| POST | `/demo/reset` | Demo deployments only (`ALLOW_DEMO_RESET`) |
