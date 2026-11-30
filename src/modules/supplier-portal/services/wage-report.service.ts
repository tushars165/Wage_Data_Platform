import { getSupplierFacilityIds } from '../../../shared/utils/supplier-scope';
import type { SupplierCycleRow } from './supplier-dashboard.service';
import type { ReportingAssignment } from '../../../shared/types';
import type { User, WageComponent, WageReport, WorkerCategory } from '../../../shared/types';
import { getRecords, upsertRecord } from '../../../shared/services/records';
import { isReportLocked } from '../../../shared/utils/report-status';
import { computeAll, facilityTotals, getCatalogue, type MeasureCatalogue, type MeasureValues } from '../../../shared/measures';
import { emptyMeasureValues, type WageReportFormValues } from '../types/wage-report-form';

export function getSupplierAssignments(user: User | null): SupplierCycleRow[] {
  if (!user?.role.startsWith('supplier') || !user.supplierId) return [];
  const allFacilities = getRecords('facilities');
  const permitted = getSupplierFacilityIds(user, allFacilities);
  if (permitted.size === 0) return [];
  const facilityMap = new Map(allFacilities.filter((facility) => facility.supplierId === user.supplierId && permitted.has(facility.id)).map((facility) => [facility.id, facility]));
  const cycleMap = new Map(getRecords('reportingCycles').map((cycle) => [cycle.id, cycle]));
  const reportMap = new Map(getRecords('wageReports').filter((report) => report.supplierId === user.supplierId).map((report) => [report.assignmentId, report]));
  return getRecords('reportingAssignments').flatMap((assignment) => {
    const facility = facilityMap.get(assignment.facilityId);
    const cycle = cycleMap.get(assignment.cycleId);
    if (!facility || !cycle) return [];
    return [{ assignment, facility, cycle, report: reportMap.get(assignment.id) }];
  }).sort((a, b) => Date.parse(a.cycle.dueDate) - Date.parse(b.cycle.dueDate));
}

export function getReportId(assignment: ReportingAssignment): string {
  const saved = getRecords('wageReports').find((report) => report.assignmentId === assignment.id);
  return saved?.id ?? `report-${assignment.id}`;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const num = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? value : 0);

/** Overlay saved or restored answers onto an all-zero form, ignoring unknown measures and non-numbers. */
function sanitizeValues(raw: unknown, catalogue: MeasureCatalogue): MeasureValues {
  const values = emptyMeasureValues(catalogue);
  if (!isRecord(raw)) return values;
  for (const [id, scopes] of Object.entries(values)) {
    const saved = raw[id];
    if (!isRecord(saved)) continue;
    for (const scope of Object.keys(scopes)) scopes[scope] = num(saved[scope]);
  }
  return values;
}

/**
 * The first wizard asked every measure once for the whole facility, with typed gross and net.
 * Those answers cannot be split by worker category, so they are placed in the permanent column; gross and net are now calculated.
 */
const LEGACY_FIELDS: Array<[legacyField: string, measureId: string]> = [
  ['regularHours', 'regularHours'], ['overtimeHours', 'overtimeHours'], ['baseWage', 'baseWage'], ['deductions', 'otherDeductions'],
  ['housingAllowance', 'housingAllowance'], ['transportAllowance', 'transportAllowance'], ['otherAllowance', 'otherAllowance'], ['bonuses', 'bonuses'],
  ['foodBenefit', 'foodBenefit'], ['accommodationBenefit', 'accommodationBenefit'], ['otherBenefit', 'otherBenefit'],
];
function migrateLegacy(legacy: Record<string, unknown>, assignmentId: string, currency: string, catalogue: MeasureCatalogue): WageReportFormValues {
  const values = emptyMeasureValues(catalogue);
  for (const [field, measureId] of LEGACY_FIELDS) if (values[measureId]) values[measureId].permanent = num(legacy[field]);
  if (Array.isArray(legacy.workerCategories)) for (const item of legacy.workerCategories) if (isRecord(item) && typeof item.category === 'string' && values.headcount && item.category in values.headcount) values.headcount[item.category] = num(item.headcount);
  return { assignmentId, currency, values };
}

/** `catalogue` must be the template the report was filled in under (see `catalogueFor`). */
export function formValuesFromReport(report: WageReport, assignment: ReportingAssignment, catalogue: MeasureCatalogue): WageReportFormValues {
  const currency = report.wageComponents[0]?.currency ?? 'USD';
  if (report.measureValues) return { assignmentId: assignment.id, currency, values: sanitizeValues(report.measureValues, getCatalogue(report.catalogueVersion)) };
  const components = new Map(report.wageComponents.map((item) => [item.kind, item.amount]));
  const legacyKinds: Record<string, string> = { regularHours: 'regular-hours', overtimeHours: 'overtime-hours', baseWage: 'base', deductions: 'deductions', housingAllowance: 'housing-allowance', transportAllowance: 'transport-allowance', otherAllowance: 'other-allowance', bonuses: 'bonuses', foodBenefit: 'food-benefit', accommodationBenefit: 'accommodation-benefit', otherBenefit: 'other-benefit' };
  const legacy: Record<string, unknown> = Object.fromEntries(Object.entries(legacyKinds).map(([field, kind]) => [field, components.get(kind) ?? 0]));
  legacy.workerCategories = report.workerCategories.map((item) => ({ category: item.name.toLowerCase(), headcount: item.headcount }));
  return migrateLegacy(legacy, assignment.id, currency, catalogue);
}

/**
 * Facility-wide summary components. The assessment and the admin report view read these kinds,
 * so they stay stable while the detailed answers live in `measureValues`.
 */
const SUMMARY_KINDS: Array<[kind: string, measureId: string]> = [
  ['regular-hours', 'regularHours'], ['overtime-hours', 'overtimeHours'], ['base', 'baseWage'], ['overtime-pay', 'overtimePay'], ['gross', 'grossPay'], ['deductions', 'totalDeductions'], ['net', 'netPay'],
  ['housing-allowance', 'housingAllowance'], ['transport-allowance', 'transportAllowance'], ['other-allowance', 'otherAllowance'], ['bonuses', 'bonuses'],
  ['food-benefit', 'foodBenefit'], ['accommodation-benefit', 'accommodationBenefit'], ['other-benefit', 'otherBenefit'],
];

/** The report is saved with the template version it was filled in under, so it can always be read back the same way. */
export function reportFromForm(user: User, row: SupplierCycleRow, values: WageReportFormValues, catalogue: MeasureCatalogue): WageReport {
  const id = getReportId(row.assignment);
  const measureValues = computeAll(values.values, catalogue);
  const totals = facilityTotals(measureValues, catalogue);
  const workerCategories: WorkerCategory[] = catalogue.categories.map((category, index) => ({ id: `${id}-worker-${index + 1}`, reportId: id, name: category.id, headcount: measureValues.headcount?.[category.id] ?? 0 }));
  // A custom template may not ask every question the summary uses; those summary lines are simply left out.
  const wageComponents: WageComponent[] = SUMMARY_KINDS.filter(([, measureId]) => catalogue.measures.some((def) => def.id === measureId)).map(([kind, measureId], index) => ({ id: `${id}-component-${index + 1}`, reportId: id, kind, amount: totals[measureId] ?? 0, currency: values.currency }));
  const existing = getRecords('wageReports').find((item) => item.assignmentId === row.assignment.id);
  return {
    id, assignmentId: row.assignment.id, supplierId: user.supplierId!, facilityId: row.facility.id, cycleId: row.cycle.id,
    // Locked reports keep their status; a returned report stays returned until it is submitted again.
    status: existing && (isReportLocked(existing.status) || existing.status === 'returned') ? existing.status : 'draft', updatedAt: new Date().toISOString(),
    ...(existing?.submittedAt ? { submittedAt: existing.submittedAt } : {}), workerCategories, wageComponents, measureValues, catalogueVersion: catalogue.version,
    // The last review is the reviewer's; the supplier carries it unchanged.
    ...(existing?.reviewComment ? { reviewComment: existing.reviewComment } : {}), ...(existing?.reviewedBy ? { reviewedBy: existing.reviewedBy } : {}), ...(existing?.reviewedAt ? { reviewedAt: existing.reviewedAt } : {}),
  };
}

export function saveSharedReportDraft(report: WageReport): boolean {
  return upsertRecord('wageReports', report);
}

/**
 * The facility's latest report from an earlier cycle that has answers, for "Copy last cycle". Only questions the
 * current template still asks are copied; the currency must match, since amounts are not converted.
 */
export function previousReportValues(row: SupplierCycleRow, currency: string, catalogue: MeasureCatalogue): { values: MeasureValues; cycleName: string; filled: number; reportId: string } | undefined {
  const cycles = new Map(getRecords('reportingCycles').map((cycle) => [cycle.id, cycle]));
  const previous = getRecords('wageReports')
    .filter((report) => report.facilityId === row.facility.id && report.cycleId !== row.cycle.id)
    .filter((report) => (cycles.get(report.cycleId)?.startDate ?? '') < row.cycle.startDate)
    .filter((report) => (report.wageComponents[0]?.currency ?? currency) === currency)
    .sort((a, b) => (cycles.get(b.cycleId)?.startDate ?? '').localeCompare(cycles.get(a.cycleId)?.startDate ?? ''))[0];
  if (!previous) return undefined;
  // Reports saved under an older template (or before templates) are converted the same way the wizard opens them.
  const assignment = getRecords('reportingAssignments').find((item) => item.id === previous.assignmentId);
  if (!assignment) return undefined;
  const values = sanitizeValues(formValuesFromReport(previous, assignment, catalogue).values, catalogue);
  const filled = Object.values(values).reduce((count, scopes) => count + Object.values(scopes).filter((value) => value !== 0).length, 0);
  return filled > 0 ? { values, cycleName: cycles.get(previous.cycleId)?.name ?? previous.cycleId, filled, reportId: previous.id } : undefined;
}
