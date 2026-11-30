# Supplier Portal Integration Handoff

Developer A owns only `src/modules/supplier-portal/`. The shared router is foundation-owned, so this file records the route bindings needed for the foundation owner to mount the completed module without moving supplier business logic into shared files.

## Route bindings

Keep the shared `PortalLayout` around the supplier route group and bind these module exports from `src/modules/supplier-portal/index.ts`:

| Supplier path | Export |
|---|---|
| `/supplier/dashboard` | `SupplierDashboardPage` |
| `/supplier/reports` | `SupplierReportsPage` |
| `/supplier/reports/new` | `WageReportWizardPage` |
| `/supplier/reports/:id` | `WageReportWizardPage` (submitted reports render read-only) |
| `/supplier/assessments` | `SupplierAssessmentsPage` |
| `/supplier/history` | `SupplierHistoryPage` |

Register the static `/reports/new` route before `/reports/:id`. The new report route reads `assignmentId` from the query string. Drafts use shared stable report IDs derived from their assignment and are stored through the shared mock repository and Dexie draft helper.

All module text registers in the `supplier` i18next namespace via `src/modules/supplier-portal/i18n.ts`. Locale files are module-owned. The screens consume the shared session context, mock repository, entity types, and storage helpers.

## Completed journey behavior

1. Supplier users see only their own permitted facilities and assignments.
2. A new report starts from an assigned open cycle. The seven steps validate inputs and save resumable drafts.
3. Draft values and local sample documents persist in IndexedDB. Shared report metadata uses the shared browser-local repository.
4. Review shows grouped form data, attached files, and clearly labeled demo warnings.
5. Submission requires browser online status and explicit confirmation. It updates the shared report status and activity log in local storage.
6. Assessment and history pages read those same report IDs. Offline draft status can be marked synced manually in the demo; this action does not contact a server.

## Prototype limits

- No backend, server sync, production authentication, or production authorization is implemented.
- Offline draft editing uses IndexedDB. The foundation registers `public/sw.js` (production builds only), which caches the app shell and loaded assets so a previously opened app reloads offline. There is no background sync or conflict handling.
- Browser `navigator.onLine` is only a connectivity hint. A manual demo sync only updates local status.
- File contents remain in a supplier-module IndexedDB database in the current browser. PDF and image previews use temporary object URLs; other file types show metadata only.
- Benchmarks and locally derived assessment values are illustrative. No proprietary wage method is represented.
- The exports are mounted in the shared router; end-to-end browser journey verification is still to be done manually.
