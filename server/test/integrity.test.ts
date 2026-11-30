import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type { WageReport } from '../../src/shared/types';
import { SEEDS } from '../src/db/seed';
import { ACCOUNTS, startApp } from './helpers';

/** Rules the browser used to be the only place to enforce: quality checks, dates, audit entries, shared cycles. */
describe('server-side integrity rules', () => {
  let t: Awaited<ReturnType<typeof startApp>>;
  before(async () => { t = await startApp(); });
  after(async () => { await t.close(); });

  const put = (cookie: string, path: string, body: unknown) => t.call({ method: 'PUT', url: `/api/v1/${path}`, cookie, body });
  /** A valid draft for assign-001 (Porto Main Factory, 2026), built from a seeded report. */
  const draftFor = (id: string): WageReport => {
    const seed = structuredClone(SEEDS.wageReports.find((report) => report.id === 'report-006')!);
    const draft: WageReport = { ...seed, id, assignmentId: 'assign-001', facilityId: 'fac-001', cycleId: 'cycle-2026-01', status: 'draft', updatedAt: new Date().toISOString() };
    delete draft.submittedAt; delete draft.reviewComment; delete draft.reviewedBy; delete draft.reviewedAt;
    draft.workerCategories = draft.workerCategories.map((item) => ({ ...item, reportId: id }));
    draft.wageComponents = draft.wageComponents.map((item) => ({ ...item, reportId: id }));
    return draft;
  };
  const activity = async (cookie: string, reportId: string) => (await t.list(cookie, 'activity-logs')).filter((row) => row.entityId === reportId);

  it('refuses to submit a report that fails the blocking quality checks', async () => {
    const supplier = await t.login(ACCOUNTS.supplierAdmin);
    const empty = { ...draftFor('report-quality'), workerCategories: [], measureValues: {} };
    assert.equal((await put(supplier, 'wage-reports/report-quality', empty)).statusCode, 200, 'an empty draft can be saved');
    const submit = await put(supplier, 'wage-reports/report-quality', { ...empty, status: 'submitted' });
    assert.equal(submit.statusCode, 400);
    assert.deepEqual(submit.json().details.rules.map((issue: { code: string }) => issue.code), ['no-workers'], 'the answer rules catch it first');
    const noAnswers = await put(supplier, 'wage-reports/report-quality', { ...empty, measureValues: undefined, status: 'submitted' });
    assert.equal(noAnswers.statusCode, 400);
    assert.deepEqual(noAnswers.json().details.quality, ['no-workers'], 'and the quality checks when there are no detailed answers');
    const draft = draftFor('report-quality');
    const netAboveGross = { ...draft, wageComponents: [...draft.wageComponents.filter((item) => item.kind !== 'net'), { id: 'wc-net', reportId: draft.id, kind: 'net', amount: 999999, currency: draft.wageComponents[0].currency }] };
    const refused = await put(supplier, 'wage-reports/report-quality', { ...netAboveGross, status: 'submitted' });
    assert.equal(refused.statusCode, 400);
    assert.ok(refused.json().details.quality.includes('net-above-gross'));
    assert.equal((await t.call({ url: '/api/v1/wage-reports/report-quality', cookie: supplier })).json().status, 'draft', 'still a draft');
  });

  it('applies the wizard\'s answer rules: numbers on every save, the whole report on submit', async () => {
    const supplier = await t.login(ACCOUNTS.supplierAdmin);
    const zero = { permanent: 0, temporary: 0, contractor: 0 };
    const values: Record<string, Record<string, number>> = {
      headcount: { ...zero, permanent: 80 }, regularHours: { ...zero, permanent: 168 }, overtimeHours: { ...zero },
      baseWage: { ...zero, permanent: 1300 }, incomeTax: { ...zero, permanent: 100 },
    };
    const draft = { ...draftFor('report-rules'), measureValues: values };
    assert.equal((await put(supplier, 'wage-reports/report-rules', draft)).statusCode, 200, 'complete answers are accepted');
    const negative = await put(supplier, 'wage-reports/report-rules', { ...draft, measureValues: { ...values, baseWage: { ...values.baseWage, permanent: -100 } } });
    assert.equal(negative.statusCode, 400, 'a negative answer is refused even in a draft');
    assert.equal(negative.json().details.rules[0].code, 'negative');
    const tooMany = await put(supplier, 'wage-reports/report-rules', { ...draft, measureValues: { ...values, regularHours: { ...values.regularHours, permanent: 5000 } } });
    assert.equal(tooMany.statusCode, 400);

    const firstCategory = Object.keys(values.headcount ?? {})[0]!;
    const noPay = Object.fromEntries(Object.entries(values).map(([id, scopes]) => [id, id === 'headcount' || id.endsWith('Hours') ? scopes : Object.fromEntries(Object.keys(scopes).map((scope) => [scope, 0]))]));
    assert.equal((await put(supplier, 'wage-reports/report-rules', { ...draft, measureValues: noPay })).statusCode, 200, 'an unfinished draft can be saved');
    const submit = await put(supplier, 'wage-reports/report-rules', { ...draft, measureValues: noPay, status: 'submitted' });
    assert.equal(submit.statusCode, 400, 'but not submitted');
    assert.ok(submit.json().details.rules.some((issue: { code: string; scope: string }) => issue.code === 'pay-missing' && issue.scope === firstCategory));
  });

  it('sets the submission date itself: a draft cannot carry an old date into the submission', async () => {
    const supplier = await t.login(ACCOUNTS.supplierAdmin);
    const draft = draftFor('report-quality');
    const saved = await put(supplier, 'wage-reports/report-quality', { ...draft, submittedAt: '2001-01-01T00:00:00.000Z' });
    assert.equal(saved.statusCode, 200);
    assert.equal(saved.json().submittedAt, undefined, 'a draft has no submission date');
    const before = Date.now();
    const submitted = await put(supplier, 'wage-reports/report-quality', { ...saved.json(), status: 'submitted', submittedAt: '2001-01-01T00:00:00.000Z' });
    assert.equal(submitted.statusCode, 200);
    assert.ok(Date.parse(submitted.json().submittedAt) >= before - 1000, 'stamped by the server');

    const entries = await activity(supplier, 'report-quality');
    assert.equal(entries.filter((row) => row.action === 'report-submitted').length, 1, 'the server records the submission');
  });

  it('keeps the first submission date when a returned report is corrected, and records the review', async () => {
    const supplier = await t.login(ACCOUNTS.supplierAdmin);
    const admin = await t.login(ACCOUNTS.orgAdmin);
    const current = (await t.call({ url: '/api/v1/wage-reports/report-quality', cookie: supplier })).json();
    const returned = await put(admin, 'wage-reports/report-quality', { ...current, status: 'returned', reviewComment: 'Add overtime' });
    assert.equal(returned.statusCode, 200);
    const fix = await put(supplier, 'wage-reports/report-quality', { ...returned.json(), submittedAt: '2001-01-01T00:00:00.000Z' });
    assert.equal(fix.json().submittedAt, current.submittedAt, 'browser date ignored while correcting');
    const resubmitted = await put(supplier, 'wage-reports/report-quality', { ...fix.json(), status: 'submitted' });
    assert.equal(resubmitted.json().submittedAt, current.submittedAt, 'first submission date kept');

    const entries = await activity(admin, 'report-quality');
    const review = entries.find((row) => row.action === 'report-returned');
    assert.ok(review, 'the server records the review');
    assert.equal(review.actorId, 'user-org-admin');
    assert.match(String(review.summary), /Add overtime/);
    assert.equal(entries.filter((row) => row.action === 'report-submitted').length, 2, 'each submission recorded once');
  });

  it('does not let anyone write workflow entries or staff entries by hand', async () => {
    const supplier = await t.login(ACCOUNTS.supplierUser);
    const admin = await t.login(ACCOUNTS.orgAdmin);
    const entry = (id: string, actorId: string, action: string) => ({ id, actorId, action, entityType: 'report', entityId: 'report-001', summary: 'Morgan Lee approved the report', createdAt: new Date().toISOString() });
    assert.equal((await put(supplier, 'activity-logs/act-1', entry('act-1', 'user-supplier-user', 'report-approved'))).statusCode, 403, 'workflow events come from the server');
    assert.equal((await put(admin, 'activity-logs/act-2', entry('act-2', 'user-org-admin', 'report-approved'))).statusCode, 403, 'even for reviewers');
    assert.equal((await put(supplier, 'activity-logs/act-3', entry('act-3', 'user-supplier-user', 'supplier-updated'))).statusCode, 403, 'staff actions are for staff');
    assert.equal((await put(supplier, 'activity-logs/act-4', entry('act-4', 'user-supplier-user', 'anything'))).statusCode, 403, 'unknown actions');
    assert.equal((await put(admin, 'activity-logs/act-5', entry('act-5', 'user-org-admin', 'supplier-updated'))).statusCode, 200);
    assert.equal((await put(supplier, 'activity-logs/act-6', { ...entry('act-6', 'user-supplier-user', 'action-plan-updated'), entityType: 'action-plan' })).statusCode, 200);
  });

  it('records sign-ins on the server', async () => {
    const cookie = await t.login(ACCOUNTS.partnerAdmin);
    const mine = (await t.list(cookie, 'activity-logs')).filter((row) => row.actorId === 'user-partner-admin' && row.action === 'login');
    assert.ok(mine.length >= 1);
  });

  it('lets only organization staff create or change the shared reporting cycles', async () => {
    const partner = await t.login(ACCOUNTS.partnerAdmin);
    const admin = await t.login(ACCOUNTS.orgAdmin);
    const cycle = (await t.list(partner, 'reporting-cycles')).find((item) => item.id === 'cycle-2025-01')!;
    const renamed = await put(partner, 'reporting-cycles/cycle-2025-01', { ...cycle, name: 'Hijacked' });
    assert.equal(renamed.statusCode, 403);
    assert.equal((await put(partner, 'reporting-cycles/cycle-new', { ...cycle, id: 'cycle-new', name: 'New' })).statusCode, 403);
    assert.equal((await t.call({ method: 'DELETE', url: '/api/v1/reporting-cycles/cycle-2025-01', cookie: partner })).statusCode, 403);
    assert.equal((await put(admin, 'reporting-cycles/cycle-new', { ...cycle, id: 'cycle-new', name: 'New' })).statusCode, 200);
    // Partner staff still assign their facilities to cycles.
    const assignment = (await t.list(partner, 'reporting-assignments'))[0];
    assert.equal((await put(partner, `reporting-assignments/assign-partner-x`, { ...assignment, id: 'assign-partner-x', cycleId: 'cycle-new' })).statusCode, 200);
  });

  it('lets only an organization admin create or change partners, and shows partner admins only their own', async () => {
    const admin = await t.login(ACCOUNTS.orgAdmin);
    const support = await t.login(ACCOUNTS.orgSupport);
    const partner = await t.login(ACCOUNTS.partnerAdmin);
    const record = { id: 'partner-new', organizationId: 'org-001', name: 'Fair Trade Africa', country: 'Kenya' };
    assert.equal((await put(support, 'partners/partner-new', record)).statusCode, 403, 'organization support cannot');
    assert.equal((await put(partner, 'partners/partner-new', record)).statusCode, 403, 'partner admins cannot');
    assert.equal((await put(admin, 'partners/partner-new', record)).statusCode, 200);
    const own = (await t.list(partner, 'partners')).map((row) => row.id);
    assert.ok(own.includes('partner-001'));
    assert.ok(!own.includes('partner-new'), 'a partner admin sees only their own partner');
    assert.equal((await put(partner, 'partners/partner-001', { id: 'partner-001', organizationId: 'org-001', name: 'Renamed', country: 'Germany' })).statusCode, 403);
  });

  it('keeps when a record was created: set on creation, never changed by later saves', async () => {
    const admin = await t.login(ACCOUNTS.orgAdmin);
    const supplier = { id: 'sup-created', partnerId: 'partner-001', organizationId: 'org-001', name: 'Created Textiles', country: 'Portugal', operatingModel: 'partner-managed', status: 'active' };
    const browserTime = new Date(Date.now() - 2000).toISOString();
    const created = await put(admin, 'suppliers/sup-created', { ...supplier, createdAt: browserTime });
    assert.equal(created.statusCode, 200);
    assert.equal(created.json().createdAt, browserTime, "the browser's time is kept when it is about now");

    const renamed = await put(admin, 'suppliers/sup-created', { ...supplier, name: 'Renamed', createdAt: '2001-01-01T00:00:00.000Z' });
    assert.equal(renamed.json().createdAt, browserTime, 'an update cannot change it');
    const withoutIt = await put(admin, 'suppliers/sup-created', { ...supplier, name: 'Renamed again' });
    assert.equal(withoutIt.json().createdAt, browserTime, 'nor drop it');

    const backdated = await put(admin, 'suppliers/sup-backdated', { ...supplier, id: 'sup-backdated', createdAt: '2001-01-01T00:00:00.000Z' });
    assert.ok(Date.parse(backdated.json().createdAt) > Date.now() - 60_000, 'a new record cannot be backdated');
    const unstamped = await put(admin, 'suppliers/sup-unstamped', { ...supplier, id: 'sup-unstamped' });
    assert.ok(unstamped.json().createdAt, 'a new record without one gets the server time');

    const seeded = (await t.list(admin, 'suppliers')).find((row) => row.id === 'sup-001')!;
    assert.equal(seeded.createdAt, undefined, 'older records have none');
    const { createdAt: _none, ...seededRecord } = seeded;
    assert.equal((await put(admin, 'suppliers/sup-001', { ...seededRecord, createdAt: new Date().toISOString() })).json().createdAt, undefined, 'and do not get one later');
  });

  it('treats a pending report (older name for "waiting for review") like a submitted one', async () => {
    const admin = await t.login(ACCOUNTS.orgAdmin);
    const pending = (await t.list(admin, 'wage-reports')).find((row) => row.status === 'pending')!;
    assert.ok(pending, 'the sample data has a pending report');
    const approved = await put(admin, `wage-reports/${pending.id}`, { ...pending, status: 'approved' });
    assert.equal(approved.statusCode, 200, 'an organization admin can approve it');
    assert.equal(approved.json().reviewedBy, 'user-org-admin');
    const entries = (await t.list(admin, 'activity-logs')).filter((row) => row.entityId === pending.id && row.action === 'report-approved');
    assert.equal(entries.length, 1, 'the approval is in the activity log');
  });
});
