import { catalogueFor, documentTypes } from '../measures';
import { getRecords } from '../services/records';
import type { WageReport } from '../types';
import { findBenchmark } from '../utils/benchmarks';
import { isReportComplete } from '../utils/report-status';

/**
 * Data quality checks on a wage report (M6). Plain rules over the report's numbers, shown to the supplier before
 * submitting and to the reviewer. Errors stop submission; warnings ask for a second look. Texts are in the common
 * namespace under `quality.<code>`.
 */
export type QualitySeverity = 'error' | 'warning';
export type QualityCode =
  | 'no-workers' | 'net-above-gross' | 'no-pay' | 'high-deductions' | 'category-unpaid' | 'regular-hours-range' | 'high-overtime'
  | 'far-below-benchmark' | 'far-above-benchmark' | 'pay-change' | 'headcount-change' | 'missing-documents';
export interface QualityIssue { code: QualityCode; severity: QualitySeverity; params?: Record<string, string | number>; }

export interface QualityContext {
  /** The facility's previous handed-in report, to compare against. */
  previous?: WageReport;
  /** Living-wage benchmark for the facility (monthly, per worker). */
  benchmark?: { amount: number; currency: string };
  /** Required document kinds with nothing uploaded. */
  missingDocuments?: number;
}

/** Thresholds, kept together so they are easy to review and adjust. */
export const QUALITY_LIMITS = {
  deductionsShare: 0.4, overtimeShare: 0.25, regularHoursMin: 80, regularHoursMax: 260,
  farBelowBenchmark: 0.5, farAboveBenchmark: 5, payChange: 0.3, headcountChange: 0.5,
} as const;

const amountOf = (report: WageReport, kind: string) => report.wageComponents.find((item) => item.kind === kind)?.amount;
const pay = (report: WageReport) => amountOf(report, 'gross') || amountOf(report, 'base') || 0;
const currencyOf = (report: WageReport) => report.wageComponents.find((item) => item.kind === 'gross' || item.kind === 'base')?.currency ?? report.wageComponents[0]?.currency;
const headcountOf = (report: WageReport) => report.workerCategories.reduce((sum, item) => sum + item.headcount, 0);
const percent = (value: number) => Math.round(value * 100);

export function checkReportQuality(report: WageReport, context: QualityContext = {}): QualityIssue[] {
  const issues: QualityIssue[] = [];
  const add = (code: QualityCode, severity: QualitySeverity, params?: QualityIssue['params']) => issues.push({ code, severity, ...(params ? { params } : {}) });
  const L = QUALITY_LIMITS;
  const headcount = headcountOf(report);
  const gross = pay(report);
  const net = amountOf(report, 'net') ?? 0;
  const deductions = amountOf(report, 'deductions') ?? 0;
  const regular = amountOf(report, 'regular-hours') ?? 0;
  const overtime = amountOf(report, 'overtime-hours') ?? 0;
  const currency = currencyOf(report);

  if (headcount <= 0) add('no-workers', 'error');
  if (gross <= 0) add('no-pay', 'warning');
  if (gross > 0 && net > gross) add('net-above-gross', 'error');
  if (gross > 0 && deductions > gross * L.deductionsShare) add('high-deductions', 'warning', { percent: percent(deductions / gross) });

  const grossByCategory = report.measureValues?.grossPay;
  if (grossByCategory && report.measureValues?.headcount) {
    const unpaid = Object.entries(report.measureValues.headcount).filter(([category, count]) => count > 0 && !(grossByCategory[category] > 0)).length;
    if (unpaid > 0) add('category-unpaid', 'warning', { count: unpaid });
  }
  if (regular > 0 && (regular < L.regularHoursMin || regular > L.regularHoursMax)) add('regular-hours-range', 'warning', { hours: regular, min: L.regularHoursMin, max: L.regularHoursMax });
  if (regular > 0 && overtime > regular * L.overtimeShare) add('high-overtime', 'warning', { percent: percent(overtime / regular) });

  const benchmark = context.benchmark;
  if (benchmark && gross > 0 && benchmark.amount > 0 && benchmark.currency === currency) {
    if (gross < benchmark.amount * L.farBelowBenchmark) add('far-below-benchmark', 'warning', { percent: percent(gross / benchmark.amount) });
    else if (gross > benchmark.amount * L.farAboveBenchmark) add('far-above-benchmark', 'warning', { times: Math.round(gross / benchmark.amount) });
  }

  const previous = context.previous;
  if (previous) {
    const before = pay(previous);
    if (before > 0 && gross > 0 && currencyOf(previous) === currency && Math.abs(gross - before) / before > L.payChange) add('pay-change', 'warning', { percent: percent((gross - before) / before) });
    const previousHeadcount = headcountOf(previous);
    if (previousHeadcount > 0 && headcount > 0 && Math.abs(headcount - previousHeadcount) / previousHeadcount > L.headcountChange) add('headcount-change', 'warning', { percent: percent((headcount - previousHeadcount) / previousHeadcount) });
  }
  if ((context.missingDocuments ?? 0) > 0) add('missing-documents', 'warning', { count: context.missingDocuments ?? 0 });
  return issues.sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'error' ? -1 : 1));
}

/** Builds the comparison data from the shared records: previous report, benchmark and required documents. */
export function qualityContextFor(report: WageReport, options: { documentCategories?: string[] } = {}): QualityContext {
  const cycles = getRecords('reportingCycles');
  const cycle = cycles.find((item) => item.id === report.cycleId);
  const facility = getRecords('facilities').find((item) => item.id === report.facilityId);
  const startOf = (cycleId: string) => cycles.find((item) => item.id === cycleId)?.startDate ?? '';
  const previous = cycle ? getRecords('wageReports')
    .filter((item) => item.facilityId === report.facilityId && item.id !== report.id && isReportComplete(item.status) && startOf(item.cycleId) < cycle.startDate)
    .sort((a, b) => startOf(b.cycleId).localeCompare(startOf(a.cycleId)))[0] : undefined;
  const lookup = facility && cycle ? findBenchmark(getRecords('regionalBenchmarks'), { country: facility.country, region: facility.region, currency: currencyOf(report) }, cycle.startDate) : undefined;
  const uploaded = new Set(options.documentCategories ?? getRecords('supportingDocuments').filter((item) => item.reportId === report.id).map((item) => item.category));
  const missingDocuments = documentTypes(catalogueFor({ report, cycle })).filter((kind) => kind.required && !uploaded.has(kind.id)).length;
  return {
    ...(previous ? { previous } : {}),
    ...(lookup?.benchmark ? { benchmark: { amount: lookup.benchmark.monthlyLivingWage, currency: lookup.benchmark.currency } } : {}),
    missingDocuments,
  };
}

export const hasBlockingIssues = (issues: QualityIssue[]) => issues.some((issue) => issue.severity === 'error');
