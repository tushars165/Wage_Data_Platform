import type { ActionPlan, ActionPlanStep, Facility, WageAssessment, WageReport } from '../types';
import { getRecords } from './records';
import { isReportComplete } from '../utils/report-status';

/**
 * Living-wage gap cost (M17) and action plan helpers (M16).
 * Assessments compare monthly pay per worker with the benchmark, so the cost to close a facility's gap for a year is
 * gap per worker × workers × 12. Illustrative: it uses the facility average, not each worker's pay.
 */
export interface FacilityGap {
  facility: Facility;
  report: WageReport;
  assessment: WageAssessment;
  workers: number;
  /** Monthly shortfall per worker (0 when at or above the benchmark). */
  monthlyGapPerWorker: number;
  annualCost: number;
  currency: string;
}

const todayIso = () => new Date().toISOString().slice(0, 10);

/** The latest assessed report for each facility, with what closing its gap would cost. */
export function facilityGaps(facilities: Facility[]): FacilityGap[] {
  const cycles = new Map(getRecords('reportingCycles').map((item) => [item.id, item]));
  const assessments = new Map(getRecords('wageAssessments').map((item) => [item.reportId, item]));
  const startOf = (report: WageReport) => cycles.get(report.cycleId)?.startDate ?? '';
  const reports = getRecords('wageReports').filter((item) => isReportComplete(item.status) && assessments.has(item.id));
  return facilities.flatMap((facility) => {
    const report = reports.filter((item) => item.facilityId === facility.id).sort((a, b) => startOf(b).localeCompare(startOf(a)))[0];
    if (!report) return [];
    const assessment = assessments.get(report.id)!;
    const workers = report.workerCategories.reduce((sum, item) => sum + item.headcount, 0);
    const monthlyGapPerWorker = Math.max(0, -assessment.gapAmount);
    const currency = assessment.benchmarkCurrency ?? getRecords('regionalBenchmarks').find((item) => item.id === assessment.benchmarkId)?.currency ?? report.wageComponents[0]?.currency ?? 'USD';
    return [{ facility, report, assessment, workers, monthlyGapPerWorker, annualCost: Math.round(monthlyGapPerWorker * workers * 12), currency }];
  });
}

/** Annual cost per currency (amounts in different currencies are never added together). */
export function costByCurrency(gaps: FacilityGap[]): Array<{ currency: string; annualCost: number; facilities: number; workers: number }> {
  const totals = new Map<string, { currency: string; annualCost: number; facilities: number; workers: number }>();
  for (const gap of gaps.filter((item) => item.annualCost > 0)) {
    const entry = totals.get(gap.currency) ?? { currency: gap.currency, annualCost: 0, facilities: 0, workers: 0 };
    entry.annualCost += gap.annualCost; entry.facilities += 1; entry.workers += gap.workers;
    totals.set(gap.currency, entry);
  }
  return [...totals.values()].sort((a, b) => a.currency.localeCompare(b.currency));
}

export const overdueSteps = (plan: ActionPlan, today = todayIso()): ActionPlanStep[] =>
  plan.status === 'done' ? [] : plan.steps.filter((step) => !step.done && step.dueDate < today);

export const planProgress = (plan: ActionPlan): number => (plan.steps.length ? Math.round((plan.steps.filter((step) => step.done).length / plan.steps.length) * 100) : 0);

export function newActionPlan(gap: { facility: Facility; report?: WageReport }, userId: string, title: string): ActionPlan {
  const now = new Date().toISOString();
  const id = `plan-${gap.facility.id}-${Date.now().toString(36)}`;
  const target = new Date(); target.setFullYear(target.getFullYear() + 1);
  return {
    id, supplierId: gap.facility.supplierId, facilityId: gap.facility.id, ...(gap.report ? { reportId: gap.report.id } : {}), title, status: 'open',
    targetDate: target.toISOString().slice(0, 10), steps: [], createdBy: userId, createdAt: now, updatedAt: now,
  };
}
