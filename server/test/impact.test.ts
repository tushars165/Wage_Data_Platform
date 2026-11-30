import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type { WageReport } from '../../src/shared/types';
import { events, kpiSnapshots } from '../src/db/schema';
import { SEEDS } from '../src/db/seed';
import { ACCOUNTS, startApp } from './helpers';

const AUTH = { authorization: 'Bearer test-cron-secret' };
const kpi = (body: { kpis: Array<{ key: string }> }, key: string) => body.kpis.find((item) => item.key === key) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

describe('impact metrics (BF-0)', () => {
  let t: Awaited<ReturnType<typeof startApp>>;
  before(async () => { t = await startApp(); });
  after(async () => { await t.close(); });

  it('shows organization admins every scope, partner admins only their own, and suppliers nothing', async () => {
    const org = await t.login(ACCOUNTS.orgAdmin);
    const all = (await t.call({ url: '/api/v1/impact?asOf=2026-06-01', cookie: org })).json();
    assert.equal(all.scope, 'all');
    assert.deepEqual(all.scopes.map((item: { id: string }) => item.id), ['all', 'partner-001', 'partner-002']);
    const saved = kpi(all, 'hours-saved');
    assert.ok(saved.value > 0, 'sample baseline and sample editing time give an estimate');
    assert.equal(saved.sample, true, 'built from sample data, so labelled sample');
    assert.match(saved.formula, /Baseline minutes per report/);

    const partner = await t.login(ACCOUNTS.partnerAdmin);
    const own = (await t.call({ url: '/api/v1/impact', cookie: partner })).json();
    assert.equal(own.scope, 'partner-001');
    assert.deepEqual(own.scopes.map((item: { id: string }) => item.id), ['partner-001']);
    assert.equal((await t.call({ url: '/api/v1/impact?scope=partner-002', cookie: partner })).statusCode, 403);
    assert.equal((await t.call({ url: '/api/v1/impact?scope=all', cookie: partner })).statusCode, 403);

    const supplier = await t.login(ACCOUNTS.supplierAdmin);
    assert.equal((await t.call({ url: '/api/v1/impact', cookie: supplier })).statusCode, 403);
  });

  it('records workflow events with IDs only, and the partner they belong to', async () => {
    const supplier = await t.login(ACCOUNTS.supplierAdmin);
    const seed = SEEDS.wageReports.find((report) => report.id === 'report-006')!;
    const draft: WageReport = { ...structuredClone(seed), id: 'report-impact-1', assignmentId: 'assign-001', facilityId: 'fac-001', cycleId: 'cycle-2026-01', status: 'draft', updatedAt: '2026-11-01T10:00:00.000Z' };
    delete draft.submittedAt; delete draft.reviewComment; delete draft.reviewedBy; delete draft.reviewedAt;
    draft.workerCategories = draft.workerCategories.map((item) => ({ ...item, reportId: draft.id }));
    draft.wageComponents = draft.wageComponents.map((item) => ({ ...item, reportId: draft.id }));
    assert.equal((await t.call({ method: 'PUT', url: `/api/v1/wage-reports/${draft.id}`, cookie: supplier, body: draft })).statusCode, 200);
    assert.equal((await t.call({ method: 'PUT', url: `/api/v1/wage-reports/${draft.id}`, cookie: supplier, body: { ...draft, status: 'submitted' } })).statusCode, 200);

    const rows = (await t.database.db.select().from(events)).filter((row) => row.props.reportId === draft.id);
    assert.deepEqual(rows.map((row) => row.event).sort(), ['report_started', 'report_submitted']);
    for (const row of rows) {
      assert.equal(row.partnerId, 'partner-001');
      assert.equal(row.userId, 'user-supplier-admin');
      assert.ok(!JSON.stringify(row.props).includes('@'), 'no email addresses');
    }
    assert.equal(rows.find((row) => row.event === 'report_submitted')!.props.onTime, true);
  });

  it('accepts only allowed browser events, for reports the caller can see', async () => {
    const supplier = await t.login(ACCOUNTS.supplierUser); // fac-001 only
    const post = (body: unknown) => t.call({ method: 'POST', url: '/api/v1/events', cookie: supplier, body });
    assert.equal((await post({ event: 'import_used', props: { reportId: 'report-impact-1', format: 'xlsx', categories: 2 } })).statusCode, 204);
    assert.equal((await post({ event: 'report_time_spent', props: { reportId: 'report-impact-1', minutes: 42 } })).statusCode, 204);
    assert.equal((await post({ event: 'report_approved', props: { reportId: 'report-impact-1' } })).statusCode, 400, 'server-only events are refused');
    assert.equal((await post({ event: 'import_used', props: { reportId: 'report-impact-1', workerName: 'Jane Doe' } })).statusCode, 400, 'unknown properties are refused');
    assert.equal((await post({ event: 'import_used', props: { reportId: 'report-impact-1', sample: true } })).statusCode, 400, 'only the seed writes sample events');
    assert.equal((await post({ event: 'import_used', props: { reportId: 'report-007' } })).statusCode, 404, 'fac-002 is outside this user\'s facilities');
    assert.equal((await t.call({ method: 'POST', url: '/api/v1/events', body: { event: 'import_used', props: { reportId: 'report-impact-1' } } })).statusCode, 401);
  });

  it('lets only an organization admin set a baseline, with a source', async () => {
    const partner = await t.login(ACCOUNTS.partnerAdmin);
    const put = (cookie: string, body: unknown) => t.call({ method: 'PUT', url: '/api/v1/impact/baselines/avg-report-minutes', cookie, body });
    assert.equal((await put(partner, { scope: 'partner-001', value: 300, source: 'Partner survey' })).statusCode, 403);
    const org = await t.login(ACCOUNTS.orgAdmin);
    assert.equal((await put(org, { scope: 'partner-001', value: 300 })).statusCode, 400, 'a source is required');
    assert.equal((await put(org, { scope: 'partner-001', value: 300, source: 'Partner survey 2025' })).statusCode, 204);
    const own = (await t.call({ url: '/api/v1/impact', cookie: partner })).json();
    assert.equal(kpi(own, 'hours-saved').inputs.baselineMinutes, 300, 'a partner baseline wins over the organization one');
    assert.equal(kpi(own, 'hours-saved').inputs.baselineSource, 'Partner survey 2025');
  });

  it('writes reproducible nightly snapshots, only for the scheduler', async () => {
    assert.equal((await t.call({ url: '/api/cron/kpi-snapshots?today=2026-06-01' })).statusCode, 403);
    const first = (await t.call({ url: '/api/cron/kpi-snapshots?today=2026-06-01', headers: AUTH })).json();
    assert.equal(first.scopes, 3);
    const before = await t.database.db.select().from(kpiSnapshots);
    await t.call({ url: '/api/cron/kpi-snapshots?today=2026-06-01', headers: AUTH });
    const again = await t.database.db.select().from(kpiSnapshots);
    assert.equal(again.length, before.length, 'the same day replaces, not adds');
    const strip = (rows: typeof before) => rows.map(({ calculatedAt: _c, ...rest }) => rest).sort((a, b) => `${a.scope}${a.kpiKey}`.localeCompare(`${b.scope}${b.kpiKey}`));
    assert.deepEqual(strip(again), strip(before), 'recalculating gives the same values and traces');

    const org = await t.login(ACCOUNTS.orgAdmin);
    const history = (await t.call({ url: '/api/v1/impact', cookie: org })).json().history;
    assert.ok(history.some((item: { period: string; kpiKey: string }) => item.period === '2026-06' && item.kpiKey === 'on-time-pct'));
  });
});
