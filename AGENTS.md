# Repository Agent Instructions

## Project boundary

The Supplier Wage Data Management Platform is one Next.js app: the React screens and the API (`/api`, implemented in `server/`) deploy together to Vercel, with PostgreSQL on Supabase (`wage` schema). `docs/api-integration-plan.md` records the phases, how each was done and the open items; `docs/deployment.md` covers production.

- The server enforces sign-in, roles, data scope, validation and workflow rules. A screen must never be the only place a rule is enforced.
- There is no mock mode. Local development uses the same API on an embedded PGlite database seeded from `src/mock-data`. Label illustrative calculations (sample benchmarks) clearly.

## Source of truth

- `foundation/00-application-foundation.md` defines Phase 0 scope and architecture.
- `shared/01-integration-and-acceptance.md` defines integration contracts and acceptance criteria.
- `developer-a-supplier-portal/` and `developer-b-admin-portal/` define module scope and ownership.
- Shared entities, IDs, browser storage keys, routes, and design tokens must remain consistent across both modules.

## Ownership

- Foundation owner: `app/` (Next.js entry points), `src/app/`, `src/shared/` (including the API contract in `src/shared/api/`), `src/mock-data/`, `src/storage/`, `src/styles/`, routing, and package configuration.
- Backend owner: `server/` (served through `app/api/[...path]/route.ts`). It implements `src/shared/api/contract.ts` and imports entity types from `src/shared/types`. It does not redefine them.
- Developer A: `src/modules/supplier-portal/` only.
- Developer B: `src/modules/admin-portal/` only.
- Module developers must not redefine shared contracts or edit the other module. Propose shared changes to the foundation owner.

## Implementation rules

- Use TypeScript strict mode and stable string IDs (for example `sup-001`, `fac-001`, `cycle-2026-01`).
- Shared contracts and central mock datasets are the sole source for cross-module entities.
- Screens and module services read and write shared records only through `src/shared/services/records.ts` (`getRecords`, `saveRecords`, `upsertRecord`, `removeRecord`), which serves records loaded from the API. Do not import `remote-records.ts` directly. Only `http-client.ts` may make network calls.
- Contract changes (endpoints, resources, error codes) go in `src/shared/api/contract.ts` and the plan first, then in `http-client.ts` and the server together.
- Access rules live in shared code that both the screens and the server run (`getAdminScope`, `scopedActivities`, `accessibleUserScope`, `getSupplierFacilityIds`, the methodology registry). When you change one, run `npm test`.
- Record shapes change in three places together: `src/shared/types`, `src/shared/schemas/entities.ts` and `server/src/db/schema.ts` with a new migration. Compile-time checks fail if they drift.
- Support English (`en`) and Simplified Chinese (`zh-CN`). Keep foundation text in shared translation resources; module text belongs in module namespaces.
- Persist only the session hint and preferences (language, theme, remembered email) in browser storage. Records live on the server. Handle unavailable or malformed storage safely.
- Follow `src/styles/tokens.css` and `src/styles/paces.css`: Nunito typography (Paces admin-template look), compact 6px radius, soft cool-blue primary (#236dc9 light), light cards on a #f6f7fb canvas, navy dark theme, and persisted light/dark themes (light is the default).
- Keep module business logic in its assigned module folder. Prefer small, accessible, responsive components over a large design system.

## Handoff requirements

Before module work proceeds, publish the shared types, mock IDs and relationships, demo account list, route list, layout usage, translation conventions, and storage helpers. Keep the integration workflow working against the same IDs in both portals.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
