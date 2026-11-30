# Shared Integration & MVP Acceptance Plan

**Participants:** Foundation Owner, Developer A, Developer B

## 1. Integration principle

The two developers own separate modules and must not duplicate each other's business logic.

- Developer A owns supplier report entry, drafts, documents, submission simulation and supplier assessment presentation.
- Developer B owns administrative master data, reporting cycle assignment, user/role UI, report monitoring and analytics.
- The foundation owner owns shared contracts, mock master data, app shell, routing and global providers.

## 2. Shared workflow contract

The integrated demo must support this sequence:

1. Admin creates a supplier.
2. Admin adds a facility under that supplier.
3. Admin creates a reporting cycle.
4. Admin assigns the facility to that cycle.
5. Supplier user logs in.
6. Supplier sees the assigned reporting cycle.
7. Supplier creates a wage report.
8. Supplier saves a draft and can resume it.
9. Supplier attaches local demo documents.
10. Supplier reviews and submits the report.
11. Supplier sees an illustrative assessment result.
12. Admin sees the report status and assessment summary in report monitoring.
13. Admin views regional and historical analytics based on mock data.

## 3. Shared identifiers

Use the same stable IDs across modules. Example:

- Supplier: `sup-001`
- Facility: `fac-001`
- Reporting cycle: `cycle-2026-01`
- Assignment: `assign-001`
- User: `user-supplier-001`
- Report: `report-001`

Do not generate unrelated IDs in each module for the same business entity.

## 4. Shared data ownership

| Entity | Master owner | Consumer |
|---|---|---|
| Organization / Partner | Foundation owner | Developer B |
| Supplier | Foundation owner; admin UI edits local demo data | A and B |
| Facility | Foundation owner; admin UI edits local demo data | A and B |
| User / Role contracts | Foundation owner; admin UI manages demo values | A and B |
| Reporting cycle / assignment | Foundation contract; Developer B manages UI | A and B |
| Wage report | Shared contract; Developer A manages report workflow | A and B |
| Assessment | Shared contract; Developer A owns illustrative result presentation | A and B |
| Activity log | Shared contract; Developer B owns admin activity view | B |

If the prototype uses browser storage, agree on one storage key/adapter per shared entity. Do not let separate pages maintain incompatible copies of the same records.

## 5. Integration rules

- Do not edit another developer's module.
- Do not edit shared files without approval.
- Request new shared types through the foundation owner.
- Avoid simultaneous edits to the same file.
- Keep module-specific translation namespaces separate.
- Keep module-specific services within each module.
- No API endpoints or network calls.
- Use local mock services and browser storage only.
- Clearly distinguish simulated data and actions from production capabilities.

## 6. End-to-end acceptance checklist

### Foundation
- [ ] Login works for all demo roles.
- [ ] Role-based portal navigation works.
- [ ] English and Chinese language switching works.
- [ ] Shared mock IDs and relationships are consistent.

### Supplier Portal
- [ ] Supplier sees assigned cycles only in the demo.
- [ ] Wage form supports all agreed sections.
- [ ] Validation works.
- [ ] Draft save/reopen works.
- [ ] Local document upload/listing works.
- [ ] Review and submit simulation works.
- [ ] Assessment and history views work.
- [ ] Basic offline draft works where supported.

### Admin Portal
- [ ] Supplier CRUD demo works.
- [ ] Facility CRUD demo works.
- [ ] Reporting cycle creation and assignment work.
- [ ] User/role management demo works.
- [ ] Both operating models can be demonstrated.
- [ ] Report monitoring reflects shared mock report status.
- [ ] Regional and historical analytics render.
- [ ] Activity log view renders.

### Integrated workflow
- [ ] Admin creates supplier/facility/cycle assignment.
- [ ] Supplier sees the assigned cycle.
- [ ] Supplier submits a report.
- [ ] Admin sees the submitted report.
- [ ] Both portals show consistent report/facility/period identifiers.
- [ ] No broken routes or console errors.
- [ ] Both language modes are usable.

## 7. Explicitly out of scope for this prototype

- Backend APIs and database.
- Production authentication and authorization.
- Production-grade tenant isolation.
- Verified proprietary wage methodology.
- Excel calculation reconciliation.
- Production offline synchronization/conflict resolution.
- Real cloud document storage and malware scanning.
- GDPR/PIPL legal and operational implementation.
- EU or mainland China hosting/deployment.
- Production audit immutability and retention controls.

## 8. Final demo script

Use one sample supplier and facility:

1. Log in as Partner Admin.
2. Create a supplier and facility.
3. Create a reporting cycle and assign the facility.
4. Log out and log in as the supplier.
5. Switch to Simplified Chinese and back to English.
6. Complete a wage report and save a draft.
7. Reload and resume the draft.
8. Attach a sample document.
9. Review and submit the report.
10. Open illustrative wage assessment results.
11. Log out and log in as Partner Admin.
12. Open report monitoring and locate the submitted report.
13. Open regional and historical analytics.
14. Demonstrate Organization Admin and Organization Support views with their configured demo permissions.

**Final success definition:** A connected, bilingual, interactive prototype in which supplier and admin workflows use consistent shared mock data, while the two developers' modules remain independently owned.
