# Admin portal integration

## Routes

- `/admin/dashboard` shows scoped operational KPIs and links into each admin workflow.
- `/admin/suppliers`, `/admin/facilities`, and `/admin/reporting-cycles` manage the shared supplier, facility, cycle, and assignment collections.
- `/admin/users` manages demo accounts. `/admin/roles` configures illustrative role permission groups.
- `/admin/reports`, `/admin/analytics`, and `/admin/activity-logs` show scoped report data, illustrative wage assessments, charts, and demo activity.

## Shared records

The module reads and writes the shared collections through `src/shared/services/records.ts`. Supplier-created reports and document metadata appear in admin report monitoring under their shared IDs. Facility assignments use stable `assign-NNN` IDs and skip duplicate facility/cycle pairs. User preference and role permission overrides remain browser-local.

## Demo boundaries

All role and organization scoping is a frontend demonstration. Browser-local records are not a backend, access-control boundary, tamper-proof audit log, or verified wage methodology. Supporting-document binary files stay in local IndexedDB; only document metadata is shown in the admin portal.
