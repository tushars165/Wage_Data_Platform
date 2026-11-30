import { isReportComplete } from '../../../shared/utils/report-status';
import { getRecords } from '../../../shared/services/records';
import type { BenchmarkMatchLevel, Facility, RegionalBenchmark, ReportingCycle, WageAssessment, WageReport } from '../../../shared/types';
import { findBenchmark, type BenchmarkLookup, type BenchmarkMiss } from '../../../shared/utils/benchmarks';
import { LEGACY_METHODOLOGY, getCurrentMethodology, assessReport, getMethodology, type Methodology, type MethodologyResult } from '../../../shared/methodology';
import type { SupplierCycleRow } from './supplier-dashboard.service';

export interface SupplierAssessmentView {
  reportId: string;
  facilityName: string;
  country: string;
  period: string;
  currency: string;
  grossWage: number;
  netWage: number;
  benchmark: RegionalBenchmark;
  /** Whether the facility's own region or the country-wide fallback record was used. */
  matchLevel?: BenchmarkMatchLevel;
  gapAmount: number;
  gapPercent: number;
  status: 'above' | 'near' | 'below';
  inKindValue: number;
  /** Gross pay plus the in-kind value that counted under the methodology. */
  countedWage?: number;
  /** Which methodology and version made the result. Undefined for results saved before versions were recorded. */
  methodology?: { id: string; version: string; illustrative: boolean; descriptionKey: string; description?: string };
  /** Per-category results and chart data. Only for reports that have detailed answers. */
  result?: MethodologyResult;
  illustrative: true;
}

const reportCurrency = (report: WageReport): string | undefined => report.wageComponents.find((item) => item.kind === 'gross' || item.kind === 'base')?.currency || report.wageComponents[0]?.currency;

/**
 * Pick the benchmark for a facility's report: its own region first, else the country-wide record,
 * and only one valid on the cycle start date and in the report's currency.
 */
export function lookupBenchmarkFor(facility: Facility, cycle: ReportingCycle, report?: WageReport): BenchmarkLookup {
  return findBenchmark(getRecords('regionalBenchmarks'), { country: facility.country, region: facility.region, currency: report ? reportCurrency(report) : undefined }, cycle.startDate);
}

/** Build the saved assessment for a submitted report, or explain why no benchmark applies. The result records which benchmark was used. */
export function computeAssessment(report: WageReport, facility: Facility, cycle: ReportingCycle): { assessment: WageAssessment; lookup: BenchmarkLookup } | { assessment?: undefined; lookup: BenchmarkLookup } {
  const lookup = lookupBenchmarkFor(facility, cycle, report);
  if (!lookup.benchmark) return { lookup };
  const { benchmark } = lookup;
  // New submissions use the current methodology version; the version is saved so the result can be reproduced later.
  const methodology = getCurrentMethodology();
  const { facility: result } = assessReport(methodology, report, benchmark.monthlyLivingWage, benchmark.currency);
  const assessment: WageAssessment = { id: `assessment-${report.id}`, reportId: report.id, grossWage: result.grossPay, netWage: result.netPay, benchmarkId: benchmark.id, gapAmount: result.gapAmount, gapPercent: result.gapPercent, status: result.status, illustrative: true,
    benchmarkMatch: lookup.level, benchmarkAmount: benchmark.monthlyLivingWage, benchmarkCurrency: benchmark.currency,
    methodologyId: methodology.id, methodologyVersion: methodology.version, countedWage: result.countedWage, inKindCounted: result.inKindCounted, inKindCap: result.inKindCap };
  return { assessment, lookup };
}

/** Why a submitted report has no assessment, for display. Undefined when one exists or can be computed. */
export function getAssessmentProblem(row: SupplierCycleRow): BenchmarkMiss | undefined {
  if (!row.report || !isReportComplete(row.report.status)) return undefined;
  if (getRecords('wageAssessments').some((item) => item.reportId === row.report?.id)) return undefined;
  return lookupBenchmarkFor(row.facility, row.cycle, row.report).miss;
}

export function getAssessmentForRow(row: SupplierCycleRow): SupplierAssessmentView | undefined {
  if (!row.report || !isReportComplete(row.report.status)) return undefined;
  const stored = getRecords('wageAssessments').find((assessment) => assessment.reportId === row.report?.id);
  // A saved assessment keeps the benchmark it was made with, even if a newer edition was uploaded later.
  const computed = stored ? undefined : computeAssessment(row.report, row.facility, row.cycle);
  const benchmark = stored ? getRecords('regionalBenchmarks').find((item) => item.id === stored.benchmarkId) : computed?.lookup.benchmark ?? undefined;
  if (!benchmark) return undefined;
  const source = stored ?? computed?.assessment;
  if (!source) return undefined;
  const inKindValue = row.report.wageComponents.filter((item) => item.kind.includes('benefit')).reduce((total, item) => total + item.amount, 0);
  // Saved results keep the methodology version they were made with; unversioned ones used the original rule.
  const methodology: Methodology | undefined = stored ? (stored.methodologyVersion ? getMethodology(stored.methodologyId, stored.methodologyVersion) : LEGACY_METHODOLOGY) : getCurrentMethodology();
  const benchmarkAmount = source.benchmarkAmount ?? benchmark.monthlyLivingWage;
  const result = methodology && row.report.measureValues ? assessReport(methodology, row.report, benchmarkAmount, source.benchmarkCurrency ?? benchmark.currency) : undefined;
  return { reportId: row.report.id, facilityName: row.facility.name, country: row.facility.country, period: row.cycle.name, currency: source.benchmarkCurrency ?? benchmark.currency, grossWage: source.grossWage, netWage: source.netWage,
    benchmark, matchLevel: source.benchmarkMatch ?? (stored ? (benchmark.region ? 'region' : 'country') : computed?.lookup.level), gapAmount: source.gapAmount, gapPercent: source.gapPercent, status: source.status, inKindValue, countedWage: source.countedWage,
    ...(methodology ? { methodology: { id: methodology.id, version: methodology.version, illustrative: methodology.illustrative, descriptionKey: methodology.descriptionKey, ...(methodology.description ? { description: methodology.description } : {}) } } : {}), ...(result ? { result } : {}), illustrative: true };
}

export function getSupplierAssessments(rows: SupplierCycleRow[]): SupplierAssessmentView[] {
  return rows.map(getAssessmentForRow).filter((assessment): assessment is SupplierAssessmentView => !!assessment);
}
