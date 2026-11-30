import type { ActionPlan, Facility, ReportingAssignment, ReportingCycle, Supplier, WageReport } from '../types';
import type { KpiBaseline, KpiKey, KpiResult, KpiUnit, UsageEvent } from './types';

/** The records the KPIs read. The caller passes everything; `computeKpis` narrows it to the scope. */
export interface KpiRecords {
  suppliers: Supplier[];
  facilities: Facility[];
  reportingCycles: ReportingCycle[];
  reportingAssignments: ReportingAssignment[];
  wageReports: WageReport[];
  actionPlans: ActionPlan[];
}

export interface KpiInput {
  records: KpiRecords;
  events: UsageEvent[];
  baselines: KpiBaseline[];
  /** Partner (tenant) to measure, or null for the whole organization. */
  partnerId: string | null;
  /** ISO date (YYYY-MM-DD). Only data up to the end of this day counts, so a snapshot can be recalculated later and give the same result. */
  asOf: string;
}

/** Features in the business-features brief that a KPI needs before it can be measured. */
const NEEDS: Partial<Record<KpiKey, string>> = { 'tickets-per-100-reports': 'BF-5', 'suppliers-multi-buyer': 'BF-1', 'renewal-rate': 'BF-6' };
/** How far back feature use counts towards adoption. */
export const ADOPTION_WINDOW_DAYS = 365;

const DAY_MS = 86_400_000;
const round1 = (value: number) => Math.round(value * 10) / 10;
const pct = (part: number, whole: number) => (whole === 0 ? null : round1((part / whole) * 100));
const days = (from: string, to: string) => (Date.parse(to.slice(0, 10)) - Date.parse(from.slice(0, 10))) / DAY_MS;
const mean = (values: number[]) => (values.length === 0 ? null : values.reduce((sum, value) => sum + value, 0) / values.length);

/**
 * All BF-0 KPIs for one scope and date. A pure function: the same records, events and date always give the same
 * numbers, which is what makes the nightly snapshots reproducible. Each result carries its formula and inputs.
 */
export function computeKpis(input: KpiInput): KpiResult[] {
  const end = `${input.asOf}T23:59:59.999Z`;
  const until = (stamp: string | undefined): stamp is string => Boolean(stamp) && (stamp as string) <= end;

  // Scope: the partner's suppliers (or all), their facilities and reports.
  const suppliers = input.records.suppliers.filter((item) => input.partnerId === null || item.partnerId === input.partnerId);
  const supplierIds = new Set(suppliers.map((item) => item.id));
  const facilityIds = new Set(input.records.facilities.filter((item) => supplierIds.has(item.supplierId)).map((item) => item.id));
  const reports = input.records.wageReports.filter((item) => supplierIds.has(item.supplierId));
  const reportById = new Map(reports.map((item) => [item.id, item]));
  const assignments = input.records.reportingAssignments.filter((item) => facilityIds.has(item.facilityId) && until(`${item.assignedAt.slice(0, 10)}T00:00:00.000Z`));
  const cycles = new Map(input.records.reportingCycles.map((item) => [item.id, item]));
  const events = input.events.filter((item) => until(item.at) && (input.partnerId === null || item.partnerId === input.partnerId));
  const baselineFor = (key: KpiKey) => input.baselines.find((item) => item.kpiKey === key && item.partnerId === (input.partnerId ?? undefined))
    ?? input.baselines.find((item) => item.kpiKey === key && item.partnerId === undefined);

  const result = (key: KpiKey, unit: KpiUnit, value: number | null, formula: string, inputs: KpiResult['inputs'], sample = false): KpiResult => ({
    key, unit, value, formula, inputs, sample, ...(value === null ? { unavailableReason: 'no-data' as const } : {}),
  });
  const needsFeature = (key: KpiKey, unit: KpiUnit, formula: string): KpiResult => ({
    key, unit, value: null, formula, inputs: {}, sample: false, unavailableReason: 'needs-feature', needsFeature: NEEDS[key],
  });

  // Time spent filling a report: editing minutes the report screen measured, summed per submitted report.
  const submitted = reports.filter((item) => until(item.submittedAt));
  const minutesByReport = new Map<string, number>();
  let timeSample = false;
  for (const event of events) {
    if (event.event !== 'report_time_spent') continue;
    const reportId = String(event.props.reportId ?? '');
    const report = reportById.get(reportId);
    if (!report || !until(report.submittedAt)) continue;
    minutesByReport.set(reportId, (minutesByReport.get(reportId) ?? 0) + Number(event.props.minutes ?? 0));
    if (event.props.sample) timeSample = true;
  }
  const totalMinutes = [...minutesByReport.values()].reduce((sum, value) => sum + value, 0);
  const avgMinutes = minutesByReport.size === 0 ? null : round1(totalMinutes / minutesByReport.size);

  // On time: first submission on or before the cycle's due date, out of reports that were due by `asOf` or already submitted.
  let due = 0; let onTime = 0;
  for (const assignment of assignments) {
    const cycle = cycles.get(assignment.cycleId);
    if (!cycle) continue;
    const report = reports.find((item) => item.assignmentId === assignment.id);
    const submittedAt = until(report?.submittedAt) ? report!.submittedAt! : undefined;
    if (!submittedAt && cycle.dueDate > input.asOf) continue; // not due yet
    due += 1;
    if (submittedAt && submittedAt.slice(0, 10) <= cycle.dueDate) onTime += 1;
  }

  // Days to close a cycle: closed cycles only, from the start date to the last submission or review in the cycle.
  const closeDays: number[] = [];
  for (const cycle of cycles.values()) {
    if (cycle.status !== 'closed' || cycle.dueDate > input.asOf) continue;
    const stamps = reports.filter((item) => item.cycleId === cycle.id).flatMap((item) => [item.submittedAt, item.reviewedAt]).filter(until);
    if (stamps.length === 0) continue;
    closeDays.push(days(cycle.startDate, stamps.sort().at(-1)!));
  }

  // Reviews per reviewer per cycle: reports with a review (approved or returned), divided by the people who reviewed them.
  const reviewsByCycle = new Map<string, { reviews: number; reviewers: Set<string> }>();
  for (const report of reports) {
    if (!report.reviewedBy || !until(report.reviewedAt)) continue;
    const entry = reviewsByCycle.get(report.cycleId) ?? { reviews: 0, reviewers: new Set<string>() };
    entry.reviews += 1;
    entry.reviewers.add(report.reviewedBy);
    reviewsByCycle.set(report.cycleId, entry);
  }
  const reviewRatios = [...reviewsByCycle.values()].map((entry) => entry.reviews / entry.reviewers.size);
  const totalReviews = [...reviewsByCycle.values()].reduce((sum, entry) => sum + entry.reviews, 0);

  // Adoption: active suppliers that used a feature in the last year.
  const activeSuppliers = suppliers.filter((item) => item.status === 'active');
  const windowStart = new Date(Date.parse(`${input.asOf}T00:00:00Z`) - ADOPTION_WINDOW_DAYS * DAY_MS).toISOString();
  const usedBy = (name: 'import_used' | 'copy_last_used') => {
    const ids = new Set<string>();
    let sample = false;
    for (const event of events) {
      if (event.event !== name || event.at < windowStart) continue;
      const supplierId = reportById.get(String(event.props.reportId ?? ''))?.supplierId;
      if (supplierId && activeSuppliers.some((item) => item.id === supplierId)) { ids.add(supplierId); if (event.props.sample) sample = true; }
    }
    return { count: ids.size, sample };
  };
  const imports = usedBy('import_used');
  const copies = usedBy('copy_last_used');
  const planSuppliers = new Set(input.records.actionPlans.filter((item) => until(item.createdAt) && item.createdAt >= windowStart && activeSuppliers.some((supplier) => supplier.id === item.supplierId)).map((item) => item.supplierId));

  // Workers covered: headcount in each facility's latest submitted report.
  const latestByFacility = new Map<string, WageReport>();
  for (const report of submitted) {
    const current = latestByFacility.get(report.facilityId);
    const start = (item: WageReport) => cycles.get(item.cycleId)?.startDate ?? '';
    if (!current || start(report) > start(current) || (start(report) === start(current) && report.submittedAt! > current.submittedAt!)) latestByFacility.set(report.facilityId, report);
  }
  const workers = [...latestByFacility.values()].reduce((sum, report) => sum + report.workerCategories.reduce((inner, category) => inner + category.headcount, 0), 0);

  // Hours saved: (minutes per report before the platform − minutes per report now) × reports processed.
  const baseline = baselineFor('avg-report-minutes');
  const hoursSaved = baseline && avgMinutes !== null ? round1(Math.max(0, baseline.value - avgMinutes) * submitted.length / 60) : null;

  const avgClose = mean(closeDays);
  const avgReviews = mean(reviewRatios);
  return [
    result('avg-report-minutes', 'minutes', avgMinutes, 'Editing minutes recorded on submitted reports ÷ reports with recorded time',
      { reportsMeasured: minutesByReport.size, totalMinutes: round1(totalMinutes) }, timeSample),
    result('on-time-pct', 'percent', pct(onTime, due), 'Reports first submitted by the cycle due date ÷ reports due (or submitted) × 100', { onTime, due }),
    result('cycle-close-days', 'days', avgClose === null ? null : round1(avgClose), 'Average days from a closed cycle\'s start date to its last submission or review',
      { closedCycles: closeDays.length }),
    result('reviews-per-reviewer', 'ratio', avgReviews === null ? null : round1(avgReviews), 'Average over cycles of (reports reviewed ÷ people who reviewed them)',
      { reviews: totalReviews, cycles: reviewRatios.length }),
    needsFeature('tickets-per-100-reports', 'ratio', 'Support tickets opened ÷ reports submitted × 100'),
    result('adoption-payroll-import', 'percent', pct(imports.count, activeSuppliers.length), `Active suppliers that imported payroll in the last ${ADOPTION_WINDOW_DAYS} days ÷ active suppliers × 100`,
      { suppliersUsing: imports.count, activeSuppliers: activeSuppliers.length }, imports.sample),
    result('adoption-copy-last', 'percent', pct(copies.count, activeSuppliers.length), `Active suppliers that copied last cycle's report in the last ${ADOPTION_WINDOW_DAYS} days ÷ active suppliers × 100`,
      { suppliersUsing: copies.count, activeSuppliers: activeSuppliers.length }, copies.sample),
    result('adoption-action-plans', 'percent', pct(planSuppliers.size, activeSuppliers.length), `Active suppliers that started an action plan in the last ${ADOPTION_WINDOW_DAYS} days ÷ active suppliers × 100`,
      { suppliersUsing: planSuppliers.size, activeSuppliers: activeSuppliers.length }),
    needsFeature('suppliers-multi-buyer', 'count', 'Suppliers sharing a report with two or more partners'),
    needsFeature('renewal-rate', 'percent', 'Subscriptions renewed ÷ subscriptions due for renewal × 100'),
    result('reports-processed', 'count', submitted.length, 'Reports submitted (including those approved later)', { submitted: submitted.length }),
    result('workers-covered', 'count', workers, 'Sum of worker headcount in each facility\'s latest submitted report', { facilities: latestByFacility.size }),
    result('hours-saved', 'hours', hoursSaved, '(Baseline minutes per report − average minutes per report now) × reports processed ÷ 60',
        { baselineMinutes: baseline?.value ?? null, baselineSource: baseline?.source ?? null, averageMinutes: avgMinutes, reportsProcessed: submitted.length },
      timeSample || Boolean(baseline?.sample)),
  ];
}
