import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Supplier, WageReport } from '../types';
import { checkEventProps } from './events';
import { computeKpis, type KpiRecords } from './kpis';
import type { KpiBaseline, UsageEvent } from './types';

const supplier = (id: string, partnerId: string): Supplier => ({ id, partnerId, organizationId: 'org-1', name: id, country: 'DE', operatingModel: 'partner-managed', status: 'active' });
const report = (id: string, overrides: Partial<WageReport>): WageReport => ({
  id, assignmentId: `a-${id}`, supplierId: 'sup-1', facilityId: 'fac-1', cycleId: 'cyc-1', status: 'submitted', updatedAt: '2026-01-01T00:00:00Z',
  workerCategories: [{ id: `w-${id}`, reportId: id, name: 'Production', headcount: 100 }], wageComponents: [], ...overrides,
});

function records(): KpiRecords {
  return {
    suppliers: [supplier('sup-1', 'p-1'), supplier('sup-2', 'p-2')],
    facilities: [
      { id: 'fac-1', supplierId: 'sup-1', name: 'F1', country: 'DE', region: '', address: '', status: 'active' },
      { id: 'fac-2', supplierId: 'sup-2', name: 'F2', country: 'DE', region: '', address: '', status: 'active' },
    ],
    reportingCycles: [
      { id: 'cyc-0', name: 'Old', year: 2025, period: 'H2', startDate: '2025-07-01', dueDate: '2025-12-20', status: 'closed' },
      { id: 'cyc-1', name: 'Now', year: 2026, period: 'H1', startDate: '2026-01-01', dueDate: '2026-03-31', status: 'open' },
    ],
    reportingAssignments: [
      { id: 'a-r0', facilityId: 'fac-1', cycleId: 'cyc-0', assignedAt: '2025-07-02' },
      { id: 'a-r1', facilityId: 'fac-1', cycleId: 'cyc-1', assignedAt: '2026-01-02' },
      { id: 'a-r2', facilityId: 'fac-2', cycleId: 'cyc-1', assignedAt: '2026-01-02' },
    ],
    wageReports: [
      report('r0', { cycleId: 'cyc-0', status: 'approved', submittedAt: '2025-12-01T10:00:00Z', reviewedBy: 'u-rev', reviewedAt: '2025-12-31T10:00:00Z', workerCategories: [{ id: 'w', reportId: 'r0', name: 'P', headcount: 80 }] }),
      report('r1', { submittedAt: '2026-04-05T10:00:00Z' }), // late
      report('r2', { supplierId: 'sup-2', facilityId: 'fac-2', submittedAt: '2026-03-01T10:00:00Z', reviewedBy: 'u-rev', reviewedAt: '2026-03-02T10:00:00Z', status: 'approved' }),
    ],
    actionPlans: [],
  };
}
const event = (name: UsageEvent['event'], props: UsageEvent['props'], partnerId = 'p-1', at = '2026-03-01T00:00:00Z'): UsageEvent => ({ id: `${name}-${at}-${JSON.stringify(props)}`, partnerId, event: name, props, at });
const value = (kpis: ReturnType<typeof computeKpis>, key: string) => kpis.find((item) => item.key === key)!;

test('on-time share counts first submissions by the due date, and skips reports not due yet', () => {
  const all = computeKpis({ records: records(), events: [], baselines: [], partnerId: null, asOf: '2026-06-01' });
  assert.equal(value(all, 'on-time-pct').value, 66.7); // r0 and r2 on time, r1 late
  assert.deepEqual(value(all, 'on-time-pct').inputs, { onTime: 2, due: 3 });
  const early = computeKpis({ records: records(), events: [], baselines: [], partnerId: null, asOf: '2026-03-15' });
  assert.deepEqual(value(early, 'on-time-pct').inputs, { onTime: 2, due: 2 }, 'r1 is not due yet and not submitted on 15 March');
});

test('a partner scope sees only its own suppliers', () => {
  const kpis = computeKpis({ records: records(), events: [], baselines: [], partnerId: 'p-2', asOf: '2026-06-01' });
  assert.equal(value(kpis, 'reports-processed').value, 1);
  assert.equal(value(kpis, 'workers-covered').value, 100);
});

test('workers covered uses each facility\'s latest submitted report', () => {
  const kpis = computeKpis({ records: records(), events: [], baselines: [], partnerId: null, asOf: '2026-06-01' });
  assert.equal(value(kpis, 'workers-covered').value, 200); // fac-1 latest is r1 (100), not r0 (80); fac-2 is r2 (100)
});

test('days to close and reviews per reviewer', () => {
  const kpis = computeKpis({ records: records(), events: [], baselines: [], partnerId: null, asOf: '2026-06-01' });
  assert.equal(value(kpis, 'cycle-close-days').value, 183); // 2025-07-01 -> 2025-12-31
  assert.equal(value(kpis, 'reviews-per-reviewer').value, 1);
});

test('hours saved needs a baseline and recorded time, and shows both', () => {
  const events = [event('report_time_spent', { reportId: 'r1', minutes: 30 }), event('report_time_spent', { reportId: 'r1', minutes: 30 }), event('report_time_spent', { reportId: 'r2', minutes: 90 }, 'p-2')];
  const without = computeKpis({ records: records(), events, baselines: [], partnerId: null, asOf: '2026-06-01' });
  assert.equal(value(without, 'avg-report-minutes').value, 75); // (60 + 90) / 2
  assert.equal(value(without, 'hours-saved').value, null);
  assert.equal(value(without, 'hours-saved').unavailableReason, 'no-data');
  const baseline: KpiBaseline = { kpiKey: 'avg-report-minutes', value: 375, source: 'Supplier survey 2025', sample: true, setBy: 'u', setAt: '2026-01-01' };
  const kpis = computeKpis({ records: records(), events, baselines: [baseline], partnerId: null, asOf: '2026-06-01' });
  const saved = value(kpis, 'hours-saved');
  assert.equal(saved.value, 15); // (375 - 75) * 3 reports / 60
  assert.equal(saved.inputs.baselineSource, 'Supplier survey 2025');
  assert.equal(saved.sample, true, 'a sample baseline marks the result as sample');
});

test('the same inputs and date give the same result (reproducible snapshots); later data is ignored', () => {
  const events = [event('import_used', { reportId: 'r1', format: 'xlsx', categories: 2 }), event('import_used', { reportId: 'r1', format: 'csv', categories: 1 }, 'p-1', '2026-07-01T00:00:00Z')];
  const first = computeKpis({ records: records(), events, baselines: [], partnerId: null, asOf: '2026-06-01' });
  assert.deepEqual(first, computeKpis({ records: records(), events, baselines: [], partnerId: null, asOf: '2026-06-01' }));
  assert.equal(value(first, 'adoption-payroll-import').value, 50); // sup-1 of 2 active suppliers
});

test('KPIs whose feature is not built say which feature they need', () => {
  const kpis = computeKpis({ records: records(), events: [], baselines: [], partnerId: null, asOf: '2026-06-01' });
  assert.equal(value(kpis, 'suppliers-multi-buyer').needsFeature, 'BF-1');
  assert.equal(value(kpis, 'renewal-rate').value, null);
});

test('event properties: only listed IDs, codes and numbers; no personal data', () => {
  assert.deepEqual(checkEventProps('import_used', { reportId: 'report-001', format: 'xlsx', categories: 3 }), { ok: true, props: { reportId: 'report-001', format: 'xlsx', categories: 3 } });
  assert.equal(checkEventProps('import_used', { reportId: 'report-001', email: 'a@b.c' }).ok, false);
  assert.equal(checkEventProps('report_started', { reportId: 'Jane Doe' }).ok, false, 'IDs cannot contain spaces');
  assert.equal(checkEventProps('report_started', { reportId: 'jane@example.com' }).ok, false, 'IDs cannot contain @');
  assert.equal(checkEventProps('report_time_spent', { reportId: 'r', minutes: 5000 }).ok, false);
  assert.deepEqual(checkEventProps('report_time_spent', { reportId: 'r', minutes: 12.5, sample: true }), { ok: true, props: { reportId: 'r', minutes: 12.5, sample: true } });
});
