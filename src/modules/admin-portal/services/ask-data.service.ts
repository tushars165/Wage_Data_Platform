import { isReportComplete } from '../../../shared/utils/report-status';
import type { Facility, ReportingAssignment, ReportingCycle, Supplier } from '../../../shared/types';
import { getRecords } from '../../../shared/services/records';

/**
 * Simulated "ask your data" engine. Entirely rule-based and local: no network, no model.
 * Answers are computed from the same scoped mock records the rest of the admin portal uses,
 * so the output is always consistent with the dashboards. The `AskDataEngine` shape is the seam
 * where a real LLM-backed service could replace this file later.
 */

export type AskQuestionId = 'belowTwoCycles' | 'worstLatest' | 'notSubmitted' | 'improved' | 'countryAverage';
export type AskColumnType = 'text' | 'percent' | 'points' | 'status';
export interface AskColumn { key: string; type: AskColumnType }
export type AskRow = Record<string, string | number>;
export interface AskAnswer { questionId: AskQuestionId; columns: AskColumn[]; rows: AskRow[] }

export const askQuestionIds: AskQuestionId[] = ['belowTwoCycles', 'worstLatest', 'notSubmitted', 'improved', 'countryAverage'];

export interface AskScope { facilities: Facility[]; suppliers: Supplier[]; cycles: ReportingCycle[]; assignments: ReportingAssignment[] }

interface GapPoint { cycle: ReportingCycle; cycleIndex: number; gap: number }

const round1 = (value: number) => Math.round(value * 10) / 10;

function buildGapHistory(scope: AskScope): Map<string, GapPoint[]> {
  const cycles = [...scope.cycles].sort((a, b) => a.startDate.localeCompare(b.startDate));
  const cycleIndex = new Map(cycles.map((cycle, index) => [cycle.id, index]));
  const facilityIds = new Set(scope.facilities.map((facility) => facility.id));
  const supplierIds = new Set(scope.suppliers.map((supplier) => supplier.id));
  const reports = getRecords('wageReports').filter((report) => facilityIds.has(report.facilityId) && supplierIds.has(report.supplierId));
  const reportById = new Map(reports.map((report) => [report.id, report]));
  const history = new Map<string, GapPoint[]>();
  for (const assessment of getRecords('wageAssessments')) {
    const report = reportById.get(assessment.reportId);
    const index = report ? cycleIndex.get(report.cycleId) : undefined;
    if (!report || index === undefined) continue;
    const points = history.get(report.facilityId) ?? [];
    points.push({ cycle: cycles[index], cycleIndex: index, gap: assessment.gapPercent });
    history.set(report.facilityId, points);
  }
  history.forEach((points) => points.sort((a, b) => a.cycleIndex - b.cycleIndex));
  return history;
}

export function answerQuestion(questionId: AskQuestionId, scope: AskScope): AskAnswer {
  const facilityById = new Map(scope.facilities.map((facility) => [facility.id, facility]));
  const supplierName = (facility: Facility) => scope.suppliers.find((supplier) => supplier.id === facility.supplierId)?.name ?? '—';
  const history = buildGapHistory(scope);

  if (questionId === 'belowTwoCycles') {
    const rows: AskRow[] = [];
    history.forEach((points, facilityId) => {
      const facility = facilityById.get(facilityId);
      if (!facility) return;
      // Latest pair of directly adjacent cycles (no skipped cycle) that were both below benchmark.
      for (let i = points.length - 2; i >= 0; i -= 1) {
        const [first, second] = [points[i], points[i + 1]];
        if (second.cycleIndex - first.cycleIndex === 1 && first.gap < 0 && second.gap < 0) {
          rows.push({ facility: facility.name, supplier: supplierName(facility), country: facility.country, periods: `${first.cycle.period} → ${second.cycle.period}`, previousGap: round1(first.gap), latestGap: round1(second.gap), facilityId });
          break;
        }
      }
    });
    rows.sort((a, b) => Number(a.latestGap) - Number(b.latestGap));
    return { questionId, rows, columns: [{ key: 'facility', type: 'text' }, { key: 'supplier', type: 'text' }, { key: 'country', type: 'text' }, { key: 'periods', type: 'text' }, { key: 'previousGap', type: 'percent' }, { key: 'latestGap', type: 'percent' }] };
  }

  if (questionId === 'worstLatest') {
    const rows: AskRow[] = [];
    history.forEach((points, facilityId) => {
      const facility = facilityById.get(facilityId);
      const latest = points[points.length - 1];
      if (facility && latest && latest.gap < 0) rows.push({ facility: facility.name, supplier: supplierName(facility), country: facility.country, period: latest.cycle.name, gap: round1(latest.gap), facilityId });
    });
    rows.sort((a, b) => Number(a.gap) - Number(b.gap));
    return { questionId, rows: rows.slice(0, 5), columns: [{ key: 'facility', type: 'text' }, { key: 'supplier', type: 'text' }, { key: 'country', type: 'text' }, { key: 'period', type: 'text' }, { key: 'gap', type: 'percent' }] };
  }

  if (questionId === 'notSubmitted') {
    const openIds = new Set(scope.cycles.filter((cycle) => cycle.status === 'open').map((cycle) => cycle.id));
    const reports = getRecords('wageReports');
    const rows: AskRow[] = [];
    for (const assignment of scope.assignments) {
      const facility = facilityById.get(assignment.facilityId);
      if (!facility || !openIds.has(assignment.cycleId)) continue;
      const report = reports.find((item) => item.assignmentId === assignment.id);
      if (isReportComplete(report?.status)) continue;
      const cycle = scope.cycles.find((item) => item.id === assignment.cycleId);
      rows.push({ facility: facility.name, supplier: supplierName(facility), country: facility.country, cycle: cycle?.name ?? assignment.cycleId, due: cycle?.dueDate ?? '—', status: report?.status ?? 'notStarted', facilityId: facility.id });
    }
    return { questionId, rows, columns: [{ key: 'facility', type: 'text' }, { key: 'supplier', type: 'text' }, { key: 'country', type: 'text' }, { key: 'cycle', type: 'text' }, { key: 'due', type: 'text' }, { key: 'status', type: 'status' }] };
  }

  if (questionId === 'improved') {
    const rows: AskRow[] = [];
    history.forEach((points, facilityId) => {
      const facility = facilityById.get(facilityId);
      if (!facility || points.length < 2) return;
      const [previous, latest] = points.slice(-2);
      const change = latest.gap - previous.gap;
      if (change > 0) rows.push({ facility: facility.name, supplier: supplierName(facility), country: facility.country, previousGap: round1(previous.gap), latestGap: round1(latest.gap), change: round1(change), facilityId });
    });
    rows.sort((a, b) => Number(b.change) - Number(a.change));
    return { questionId, rows, columns: [{ key: 'facility', type: 'text' }, { key: 'supplier', type: 'text' }, { key: 'country', type: 'text' }, { key: 'previousGap', type: 'percent' }, { key: 'latestGap', type: 'percent' }, { key: 'change', type: 'points' }] };
  }

  const byCountry = new Map<string, { sum: number; count: number; facilities: Set<string> }>();
  history.forEach((points, facilityId) => {
    const facility = facilityById.get(facilityId);
    if (!facility) return;
    const entry = byCountry.get(facility.country) ?? { sum: 0, count: 0, facilities: new Set<string>() };
    points.forEach((point) => { entry.sum += point.gap; entry.count += 1; });
    entry.facilities.add(facilityId);
    byCountry.set(facility.country, entry);
  });
  const rows: AskRow[] = [...byCountry.entries()].map(([country, entry]) => ({ country, facilities: entry.facilities.size, assessments: entry.count, gap: round1(entry.sum / entry.count) })).sort((a, b) => Number(a.gap) - Number(b.gap));
  return { questionId: 'countryAverage', rows, columns: [{ key: 'country', type: 'text' }, { key: 'facilities', type: 'text' }, { key: 'assessments', type: 'text' }, { key: 'gap', type: 'percent' }] };
}

const keywordRules: { id: AskQuestionId; pattern: RegExp }[] = [
  { id: 'belowTwoCycles', pattern: /consecutive|in a row|two (cycles|periods)|2 (cycles|periods)|back[- ]to[- ]back|连续|两个周期|两期/i },
  { id: 'notSubmitted', pattern: /overdue|missing|pending|not submitted|unsubmitted|haven'?t submitted|outstanding|逾期|未提交|缺少|尚未/i },
  { id: 'improved', pattern: /improv|better|increas|progress|rose|改善|提高|提升|好转/i },
  { id: 'countryAverage', pattern: /average|by country|per country|each country|平均|各国|按国家/i },
  { id: 'worstLatest', pattern: /worst|lowest|most below|biggest gap|largest gap|below benchmark|under benchmark|低于基准|差距最大|最低/i },
];

/** Maps a typed question to the closest supported question, or null when nothing matches. */
export function matchQuestion(text: string): AskQuestionId | null {
  const normalized = text.trim();
  if (!normalized) return null;
  return keywordRules.find((rule) => rule.pattern.test(normalized))?.id ?? null;
}
