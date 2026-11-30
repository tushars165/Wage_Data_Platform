import { FACILITY, type AssessmentStatus, type ChartSpec, type Methodology, type MethodologyInput, type MethodologyParams, type MethodologyResult, type ScopeResult } from './types';

const round2 = (value: number): number => Math.round((Number.isFinite(value) ? value : 0) * 100) / 100;
const round1 = (value: number): number => Math.round((Number.isFinite(value) ? value : 0) * 10) / 10;
const get = (scope: Record<string, number> | undefined, id: string): number => { const value = scope?.[id]; return typeof value === 'number' && Number.isFinite(value) ? value : 0; };

const statusFor = (gapPercent: number, band: number): AssessmentStatus => (gapPercent >= band ? 'above' : gapPercent >= -band ? 'near' : 'below');

/** The rule for one scope. Pure: same input and parameters always give the same result. */
function assessScope(scope: Record<string, number>, benchmark: number, params: MethodologyParams): ScopeResult {
  const grossPay = get(scope, 'grossPay');
  const netPay = get(scope, 'netPay');
  const inKindTotal = get(scope, 'inKindTotal');
  // Take-home: what reaches the worker after deductions. Overtime pay, when left out, is taken off at its paid amount.
  const basePay = params.wageBasis === 'take-home' ? netPay : grossPay;
  const overtimeExcluded = params.excludeOvertime ? Math.min(get(scope, 'overtimePay'), Math.max(basePay, 0)) : 0;
  const cashWage = round2(basePay - overtimeExcluded);
  const inKindCap = round2((benchmark * params.inKindCapPercentOfBenchmark) / 100);
  const inKindCounted = round2(Math.min(inKindTotal, inKindCap));
  const countedWage = round2(cashWage + inKindCounted);
  const gapAmount = round2(countedWage - benchmark);
  const gapPercent = benchmark ? round1((gapAmount / benchmark) * 100) : 0;
  return { grossPay, netPay, cashWage, overtimeExcluded: round2(overtimeExcluded), inKindTotal, inKindCap, inKindCounted, inKindExcess: round2(inKindTotal - inKindCounted), countedWage, gapAmount, gapPercent, status: statusFor(gapPercent, params.nearBandPercent) };
}

function buildCharts(scopeIds: string[], scopes: MethodologyInput['scopes'], results: Record<string, ScopeResult>, benchmark: number): ChartSpec[] {
  const row = (scope: string, values: Record<string, number>) => ({ scope, ...values });
  const hasDetail = scopeIds.some((id) => id !== FACILITY) && 'baseWage' in (scopes[FACILITY] ?? {});
  const charts: ChartSpec[] = [
    { id: 'wage-vs-benchmark', titleKey: 'methodology.charts.wageVsBenchmark.title', hintKey: 'methodology.charts.wageVsBenchmark.hint', type: 'bar', series: [{ key: 'countedWage', labelKey: 'methodology.series.countedWage' }],
      data: scopeIds.map((id) => row(id, { countedWage: results[id]!.countedWage })), reference: { labelKey: 'methodology.series.benchmark', value: benchmark } },
  ];
  if (hasDetail) charts.push({ id: 'pay-composition', titleKey: 'methodology.charts.composition.title', hintKey: 'methodology.charts.composition.hint', type: 'stacked',
    series: [{ key: 'baseWage', labelKey: 'methodology.series.baseWage' }, { key: 'overtimePay', labelKey: 'methodology.series.overtimePay' }, { key: 'allowances', labelKey: 'methodology.series.allowances' }, { key: 'bonuses', labelKey: 'methodology.series.bonuses' }, { key: 'inKindCounted', labelKey: 'methodology.series.inKindCounted' }],
    data: scopeIds.map((id) => { const s = scopes[id] ?? {}; return row(id, { baseWage: get(s, 'baseWage'), overtimePay: get(s, 'overtimePay'), allowances: round2(get(s, 'housingAllowance') + get(s, 'transportAllowance') + get(s, 'otherAllowance')), bonuses: get(s, 'bonuses'), inKindCounted: results[id]!.inKindCounted }); }) });
  charts.push({ id: 'inkind-vs-cap', titleKey: 'methodology.charts.inKind.title', hintKey: 'methodology.charts.inKind.hint', type: 'stacked',
    series: [{ key: 'inKindCounted', labelKey: 'methodology.series.inKindCounted' }, { key: 'inKindExcess', labelKey: 'methodology.series.inKindExcess' }],
    data: scopeIds.map((id) => row(id, { inKindCounted: results[id]!.inKindCounted, inKindExcess: results[id]!.inKindExcess })) });
  charts.push({ id: 'gross-to-net', titleKey: 'methodology.charts.grossToNet.title', hintKey: 'methodology.charts.grossToNet.hint', type: 'stacked',
    series: [{ key: 'netPay', labelKey: 'methodology.series.netPay' }, { key: 'deductions', labelKey: 'methodology.series.deductions' }],
    data: scopeIds.map((id) => { const r = results[id]!; return row(id, { netPay: r.netPay, deductions: round2(Math.max(0, r.grossPay - r.netPay)) }); }) });
  return charts;
}

/** Build one versioned rule set. All versions share this code; they differ only in parameters. */
export function createMethodology(config: Pick<Methodology, 'id' | 'version' | 'descriptionKey' | 'params'> & { illustrative?: boolean; description?: string }): Methodology {
  return {
    id: config.id, version: config.version, descriptionKey: config.descriptionKey, ...(config.description ? { description: config.description } : {}), params: config.params, illustrative: config.illustrative ?? true,
    assess(input: MethodologyInput): MethodologyResult {
      const facilityScope = input.scopes[FACILITY] ?? {};
      // Worker categories with no workers and no pay are left out, so empty columns do not show up in results or charts.
      const categoryIds = Object.keys(input.scopes).filter((id) => id !== FACILITY && (get(input.scopes[id], 'headcount') > 0 || get(input.scopes[id], 'grossPay') > 0));
      const results: Record<string, ScopeResult> = { [FACILITY]: assessScope(facilityScope, input.benchmarkAmount, config.params) };
      for (const id of categoryIds) results[id] = assessScope(input.scopes[id] ?? {}, input.benchmarkAmount, config.params);
      const { [FACILITY]: facility, ...categories } = results;
      const scopeIds = categoryIds.length > 1 ? [...categoryIds, FACILITY] : [FACILITY];
      return { methodologyId: config.id, version: config.version, currency: input.currency, benchmarkAmount: input.benchmarkAmount, facility: facility!, categories, charts: buildCharts(scopeIds, input.scopes, results, input.benchmarkAmount) };
    },
  };
}
