import { computeAll, facilityTotals, getCatalogue, type MeasureCatalogue, type MeasureValues } from '../measures';
import type { WageReport } from '../types';
import { FACILITY, type Methodology, type MethodologyInput, type MethodologyResult } from './types';

/** Turn a saved report into engine input: one scope per worker category plus the facility-wide figures. */
export function scopesFromMeasureValues(measureValues: MeasureValues, catalogue: MeasureCatalogue): MethodologyInput['scopes'] {
  const values = computeAll(measureValues, catalogue);
  const scopes: MethodologyInput['scopes'] = { [FACILITY]: facilityTotals(values, catalogue) };
  for (const category of catalogue.categories) {
    scopes[category.id] = Object.fromEntries(catalogue.measures.filter((def) => def.perCategory).map((def) => [def.id, values[def.id]?.[category.id] ?? 0]));
  }
  return scopes;
}

/** Older reports only have facility-wide summary components. */
function scopesFromComponents(report: WageReport): MethodologyInput['scopes'] {
  const amount = (kind: string) => report.wageComponents.find((item) => item.kind === kind)?.amount;
  const grossPay = amount('gross') ?? 0;
  const inKindTotal = report.wageComponents.filter((item) => item.kind.includes('benefit')).reduce((sum, item) => sum + item.amount, 0);
  return { [FACILITY]: { grossPay, netPay: amount('net') ?? grossPay, inKindTotal } };
}

export function assessReport(methodology: Methodology, report: WageReport, benchmarkAmount: number, currency: string): MethodologyResult {
  // The report is read with the template it was filled in under, not the current one.
  const scopes = report.measureValues ? scopesFromMeasureValues(report.measureValues, getCatalogue(report.catalogueVersion)) : scopesFromComponents(report);
  return methodology.assess({ scopes, benchmarkAmount, currency });
}
