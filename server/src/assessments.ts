import { assessReport, getCurrentMethodology } from '../../src/shared/methodology';
import { findBenchmark } from '../../src/shared/utils/benchmarks';
import { isReportComplete } from '../../src/shared/utils/report-status';
import type { WageAssessment, WageReport } from '../../src/shared/types';
import { withSnapshot, type Snapshot } from './access';

/**
 * Server-side assessment of a submitted report (Phase 5). Same rules as the app's `computeAssessment`: the benchmark
 * valid on the cycle start date for the facility's region (else the country), in the report's currency, and the
 * newest published methodology version. Runs the shared methodology code against database records, so the result
 * does not depend on numbers sent by the browser.
 */
const reportCurrency = (report: WageReport): string | undefined =>
  report.wageComponents.find((item) => item.kind === 'gross' || item.kind === 'base')?.currency || report.wageComponents[0]?.currency;

export function computeServerAssessment(snapshot: Snapshot, report: WageReport): WageAssessment | null {
  const facility = snapshot.facilities.find((item) => item.id === report.facilityId);
  const cycle = snapshot.reportingCycles.find((item) => item.id === report.cycleId);
  if (!facility || !cycle) return null;
  return withSnapshot(snapshot, () => {
    const lookup = findBenchmark(snapshot.regionalBenchmarks, { country: facility.country, region: facility.region, currency: reportCurrency(report) }, cycle.startDate);
    if (!lookup.benchmark) return null;
    const { benchmark } = lookup;
    const methodology = getCurrentMethodology();
    const { facility: result } = assessReport(methodology, report, benchmark.monthlyLivingWage, benchmark.currency);
    return {
      id: `assessment-${report.id}`, reportId: report.id, grossWage: result.grossPay, netWage: result.netPay, benchmarkId: benchmark.id,
      gapAmount: result.gapAmount, gapPercent: result.gapPercent, status: result.status, illustrative: true,
      benchmarkMatch: lookup.level, benchmarkAmount: benchmark.monthlyLivingWage, benchmarkCurrency: benchmark.currency,
      methodologyId: methodology.id, methodologyVersion: methodology.version, countedWage: result.countedWage, inKindCounted: result.inKindCounted, inKindCap: result.inKindCap,
    };
  });
}

/**
 * Submitted or approved reports that have no assessment yet (no benchmark applied when they were submitted) and can be
 * assessed now. Called after a benchmark is saved, so suppliers and reviewers get results without anyone re-submitting.
 * Existing assessments are never changed: a saved result keeps the benchmark and methodology it was made with.
 */
export function pendingAssessments(snapshot: Snapshot): WageAssessment[] {
  const assessed = new Set(snapshot.wageAssessments.map((item) => item.reportId));
  return snapshot.wageReports
    .filter((report) => isReportComplete(report.status) && !assessed.has(report.id))
    .map((report) => computeServerAssessment(snapshot, report))
    .filter((assessment): assessment is WageAssessment => assessment !== null);
}
