import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { recordVersion } from '../../src/shared/api/record-version';
import { entitySchemas } from '../../src/shared/schemas/entities';
import type { CollectionTypes, WageReport } from '../../src/shared/types';
import { computeAssessment } from '../../src/modules/supplier-portal/services/assessment.service';
import { eq } from 'drizzle-orm';
import { loadSnapshot, withSnapshot } from '../src/access';
import { wageAssessments } from '../src/db/schema';
import { SEEDS } from '../src/db/seed';
import { ACCOUNTS, startApp } from './helpers';

describe('record rules and workflow', () => {
  let t: Awaited<ReturnType<typeof startApp>>;
  before(async () => { t = await startApp(); });
  after(async () => { await t.close(); });

  it('every seed record passes the shared schemas', () => {
    for (const [collection, records] of Object.entries(SEEDS) as Array<[keyof CollectionTypes, unknown[]]>) {
      for (const record of records) {
        const result = entitySchemas[collection].safeParse(record);
        assert.ok(result.success, `${collection}: ${JSON.stringify(result.error?.issues[0])}`);
      }
    }
  });

  it('rejects invalid records with readable reasons', async () => {
    const admin = await t.login(ACCOUNTS.orgAdmin);
    const bad = await t.call({ method: 'PUT', url: '/api/v1/reporting-cycles/cycle-x', cookie: admin, body: { id: 'cycle-x', name: 'X', year: 2026, period: 'Annual', startDate: '2026-05-01', dueDate: '2026-01-01', status: 'open' } });
    assert.equal(bad.statusCode, 400);
    assert.match(bad.json().message, /dueDate: The due date must not be before the start date/);
    const extra = await t.call({ method: 'PUT', url: '/api/v1/suppliers/sup-001', cookie: admin, body: { ...SEEDS.suppliers[0], colour: 'red' } });
    assert.equal(extra.statusCode, 400);
  });

  it('stores supplier and facility contacts on the record, and checks them', async () => {
    const admin = await t.login(ACCOUNTS.orgAdmin);
    const supplier = { ...SEEDS.suppliers[0], contactName: 'Rita Gomes', contactEmail: 'rita@example.demo', contactPhone: '+351 22 123 4567' };
    assert.equal((await t.call({ method: 'PUT', url: `/api/v1/suppliers/${supplier.id}`, cookie: admin, body: supplier })).statusCode, 200);
    const stored = (await t.call({ url: `/api/v1/suppliers/${supplier.id}`, cookie: admin })).json();
    assert.deepEqual([stored.contactName, stored.contactEmail, stored.contactPhone], ['Rita Gomes', 'rita@example.demo', '+351 22 123 4567']);
    const facility = (await t.call({ url: '/api/v1/facilities/fac-001', cookie: admin })).json();
    assert.equal('contactName' in facility, false, 'unset contact fields are left out');
    const bad = await t.call({ method: 'PUT', url: '/api/v1/facilities/fac-001', cookie: admin, body: { ...facility, contactEmail: 'not-an-email' } });
    assert.equal(bad.statusCode, 400);
    assert.match(bad.json().message, /contactEmail/);
  });

  it('assesses reports that were waiting for a benchmark as soon as one is saved', async () => {
    const admin = await t.login(ACCOUNTS.orgAdmin);
    const waiting = SEEDS.wageAssessments[0]!;
    // Simulate a report submitted before its benchmark existed: it has no assessment yet.
    await t.database.db.delete(wageAssessments).where(eq(wageAssessments.id, waiting.id));
    assert.equal((await t.list(admin, 'wage-assessments')).some((item) => item.reportId === waiting.reportId), false);
    const benchmark = (await t.call({ url: `/api/v1/regional-benchmarks/${waiting.benchmarkId}`, cookie: admin })).json();
    const saved = await t.call({ method: 'PUT', url: `/api/v1/regional-benchmarks/${benchmark.id}`, cookie: admin, body: { ...benchmark, notes: 'Corrected source reference' } });
    assert.equal(saved.statusCode, 200);
    const filled = (await t.list(admin, 'wage-assessments')).find((item) => item.reportId === waiting.reportId);
    assert.ok(filled, 'the waiting report now has an assessment');
    assert.equal(filled.methodologyVersion, '2.0.0', 'made with the current methodology');
    assert.equal(filled.benchmarkId, benchmark.id);
    assert.ok((await t.list(admin, 'activity-logs')).some((item) => item.action === 'assessments-completed'), 'the automatic step is logged');
  });

  it('refuses a stale save (If-Match) and accepts the current version', async () => {
    const admin = await t.login(ACCOUNTS.orgAdmin);
    const current = (await t.call({ url: '/api/v1/facilities/fac-003', cookie: admin })).json();
    const version = await recordVersion(current);
    const first = await t.call({ method: 'PUT', url: '/api/v1/facilities/fac-003', cookie: admin, headers: { 'if-match': `"${version}"` }, body: { ...current, address: 'First edit' } });
    assert.equal(first.statusCode, 200);
    const stale = await t.call({ method: 'PUT', url: '/api/v1/facilities/fac-003', cookie: admin, headers: { 'if-match': `"${version}"` }, body: { ...current, address: 'Second edit from an old copy' } });
    assert.equal(stale.statusCode, 409);
    assert.match(stale.json().message, /changed by someone else/);
    assert.equal((await t.call({ url: '/api/v1/facilities/fac-003', cookie: admin })).json().address, 'First edit');
  });

  it('runs the report workflow: draft, submit with server-side assessment, then locked', async () => {
    const supplier = await t.login(ACCOUNTS.supplierAdmin);
    const seed = SEEDS.wageReports.find((report) => report.id === 'report-006')!;
    const draft: WageReport = { ...structuredClone(seed), id: 'report-assign-001', assignmentId: 'assign-001', facilityId: 'fac-001', cycleId: 'cycle-2026-01', status: 'draft', updatedAt: '2026-11-01T10:00:00.000Z' };
    delete draft.submittedAt; delete draft.reviewComment; delete draft.reviewedBy; delete draft.reviewedAt;
    draft.workerCategories = draft.workerCategories.map((item) => ({ ...item, reportId: draft.id }));
    draft.wageComponents = draft.wageComponents.map((item) => ({ ...item, reportId: draft.id }));
    assert.equal((await t.call({ method: 'PUT', url: '/api/v1/wage-reports/report-assign-001', cookie: supplier, body: draft })).statusCode, 200);

    const wrongStatus = await t.call({ method: 'PUT', url: '/api/v1/wage-reports/report-assign-001', cookie: supplier, body: { ...draft, status: 'returned' } });
    assert.equal(wrongStatus.statusCode, 403, 'suppliers cannot set returned');

    const submitted = await t.call({ method: 'PUT', url: '/api/v1/wage-reports/report-assign-001', cookie: supplier, body: { ...draft, status: 'submitted', submittedAt: '1999-01-01T00:00:00.000Z' } });
    assert.equal(submitted.statusCode, 200);
    assert.notEqual(submitted.json().submittedAt, '1999-01-01T00:00:00.000Z', 'server sets the submission time');

    const assessment = (await t.call({ url: '/api/v1/wage-assessments/assessment-report-assign-001', cookie: supplier })).json();
    // The same numbers the app itself would calculate for this report.
    const snapshot = await loadSnapshot(t.database.db);
    const report = snapshot.wageReports.find((item) => item.id === 'report-assign-001')!;
    const facility = snapshot.facilities.find((item) => item.id === 'fac-001')!;
    const cycle = snapshot.reportingCycles.find((item) => item.id === 'cycle-2026-01')!;
    const expected = withSnapshot(snapshot, () => computeAssessment(report, facility, cycle)).assessment;
    assert.ok(expected);
    assert.deepEqual(assessment, JSON.parse(JSON.stringify(expected)));

    const forged = await t.call({ method: 'PUT', url: '/api/v1/wage-assessments/assessment-report-assign-001', cookie: supplier, body: { ...assessment, grossWage: 999999, gapAmount: 999999 } });
    assert.equal(forged.statusCode, 200);
    assert.equal(forged.json().grossWage, assessment.grossWage, 'browser numbers are replaced by the server calculation');

    const locked = await t.call({ method: 'PUT', url: '/api/v1/wage-reports/report-assign-001', cookie: supplier, body: { ...draft, status: 'draft' } });
    assert.equal(locked.statusCode, 409);
    const admin = await t.login(ACCOUNTS.orgAdmin);
    assert.equal((await t.call({ method: 'PUT', url: '/api/v1/wage-reports/report-assign-001', cookie: admin, body: draft })).statusCode, 403, 'admins do not edit supplier reports');
  });

  it('reviews: return with a comment, supplier corrects and resubmits, then approve locks it', async () => {
    const supplier = await t.login(ACCOUNTS.supplierAdmin);
    const admin = await t.login(ACCOUNTS.orgAdmin);
    const url = '/api/v1/wage-reports/report-assign-001';
    const submitted = (await t.call({ url, cookie: admin })).json();
    assert.equal(submitted.status, 'submitted');

    assert.equal((await t.call({ method: 'PUT', url, cookie: admin, body: { ...submitted, status: 'returned' } })).statusCode, 400, 'returning needs a comment');
    assert.equal((await t.call({ method: 'PUT', url, cookie: admin, body: { ...submitted, status: 'returned', reviewComment: 'Fix it', workerCategories: [] } })).statusCode, 403, 'a review cannot change the data');
    const supplierUser = await t.login(ACCOUNTS.supplierUser);
    assert.equal((await t.call({ method: 'PUT', url, cookie: supplierUser, body: { ...submitted, status: 'approved' } })).statusCode, 409, 'suppliers cannot approve');

    const returned = await t.call({ method: 'PUT', url, cookie: admin, body: { ...submitted, status: 'returned', reviewComment: 'Overtime hours look too high.', reviewedBy: 'someone-else' } });
    assert.equal(returned.statusCode, 200);
    assert.equal(returned.json().reviewedBy, 'user-org-admin', 'the server records the reviewer');

    const back = returned.json();
    assert.equal((await t.call({ method: 'PUT', url, cookie: supplier, body: { ...back, status: 'draft', reviewComment: 'Nothing wrong' } })).statusCode, 403, 'suppliers cannot rewrite the review');
    assert.equal((await t.call({ method: 'PUT', url, cookie: supplier, body: { ...back, workerCategories: back.workerCategories.map((item: { headcount: number }) => ({ ...item, headcount: item.headcount + 1 })) } })).statusCode, 200, 'a returned report opens for corrections and stays returned');
    const resubmitted = await t.call({ method: 'PUT', url, cookie: supplier, body: { ...back, status: 'submitted' } });
    const resubmittedReport = resubmitted.json() as WageReport;
    assert.equal(resubmitted.statusCode, 200);

    const ok = await t.call({ method: 'PUT', url, cookie: admin, body: { ...resubmittedReport, status: 'approved', reviewComment: 'Looks right.' } });
    const approvedReport = ok.json() as WageReport;
    assert.equal(ok.statusCode, 200);
    assert.equal((await t.call({ method: 'PUT', url, cookie: admin, body: { ...approvedReport, status: 'returned', reviewComment: 'Again' } })).statusCode, 409, 'an approved report is final');
    assert.equal((await t.call({ method: 'PUT', url, cookie: supplier, body: { ...approvedReport, status: 'draft' } })).statusCode, 409, 'and locked for the supplier');
  });

  it('action plans: suppliers and support staff in scope only', async () => {
    const plan = { id: 'plan-900', supplierId: 'sup-001', facilityId: 'fac-001', title: 'Raise base pay', status: 'open', targetDate: '2027-01-31', steps: [{ id: 'plan-900-step-1', text: 'Agree budget', owner: 'HR', dueDate: '2026-12-01', done: false }], createdBy: 'x', createdAt: '2000-01-01T00:00:00Z', updatedAt: '2000-01-01T00:00:00Z' };
    const supplierUser = await t.login(ACCOUNTS.supplierUser);
    const created = await t.call({ method: 'PUT', url: '/api/v1/action-plans/plan-900', cookie: supplierUser, body: plan });
    assert.equal(created.statusCode, 200);
    assert.equal(created.json().createdBy, 'user-supplier-user', 'the server records who created it');
    assert.equal((await t.call({ method: 'PUT', url: '/api/v1/action-plans/plan-901', cookie: supplierUser, body: { ...plan, id: 'plan-901', facilityId: 'fac-002' } })).statusCode, 403, 'facility not permitted to this user');
    assert.equal((await t.call({ method: 'PUT', url: '/api/v1/action-plans/plan-902', cookie: supplierUser, body: { ...plan, id: 'plan-902', facilityId: 'fac-005' } })).statusCode, 403, 'facility of another supplier');
    const support = await t.login(ACCOUNTS.orgSupport);
    assert.equal((await t.call({ method: 'PUT', url: '/api/v1/action-plans/plan-900', cookie: support, body: { ...plan, status: 'in-progress' } })).statusCode, 200, 'support staff in scope can update');
    const other = await t.login(ACCOUNTS.supplierAdmin);
    assert.ok((await t.list(other, 'action-plans')).some((row) => row.id === 'plan-900'));
    const partner = await t.login(ACCOUNTS.partnerAdmin);
    const partnerSuppliers = new Set<unknown>((await t.list(partner, 'suppliers')).map((row) => row.id));
    const partnerPlans = await t.list(partner, 'action-plans');
    assert.ok(partnerPlans.some((row) => row.id === 'plan-900') && partnerPlans.every((row) => partnerSuppliers.has(row.supplierId)), 'partners see their suppliers\' plans only');
    assert.equal((await t.call({ method: 'DELETE', url: '/api/v1/action-plans/plan-900', cookie: supplierUser })).statusCode, 204);
  });

  it('keeps published versions immutable and the activity log append-only', async () => {
    const admin = await t.login(ACCOUNTS.orgAdmin);
    const now = '2026-11-01T10:00:00.000Z';
    const version = { id: 'method-x', methodologyId: 'illustrative-wage-gap', version: '2.0.0', status: 'draft', nearBandPercent: 5, inKindCapPercent: 10, notes: 'x', createdBy: 'user-org-admin', createdAt: now, updatedAt: now };
    assert.equal((await t.call({ method: 'PUT', url: '/api/v1/methodology-versions/method-x', cookie: admin, body: version })).statusCode, 200);
    assert.equal((await t.call({ method: 'PUT', url: '/api/v1/methodology-versions/method-x', cookie: admin, body: { ...version, status: 'published', publishedBy: 'user-org-admin', publishedAt: now } })).statusCode, 200);
    assert.equal((await t.call({ method: 'PUT', url: '/api/v1/methodology-versions/method-x', cookie: admin, body: { ...version, nearBandPercent: 9, status: 'published' } })).statusCode, 409);
    assert.equal((await t.call({ method: 'DELETE', url: '/api/v1/methodology-versions/method-x', cookie: admin })).statusCode, 409);

    const entry = { id: 'activity-x', actorId: 'user-org-admin', action: 'user-updated', entityType: 'user', entityId: 'user-org-admin', summary: 'x', createdAt: '1999-01-01T00:00:00Z' };
    const created = await t.call({ method: 'PUT', url: '/api/v1/activity-logs/activity-x', cookie: admin, body: entry });
    assert.equal(created.statusCode, 200);
    assert.notEqual(created.json().createdAt, entry.createdAt, 'server time');
    assert.equal((await t.call({ method: 'PUT', url: '/api/v1/activity-logs/activity-y', cookie: admin, body: { ...entry, id: 'activity-y', actorId: 'user-partner-admin' } })).statusCode, 403, 'not on behalf of others');
    assert.equal((await t.call({ method: 'DELETE', url: '/api/v1/activity-logs/activity-x', cookie: admin })).statusCode, 403);
  });
});
