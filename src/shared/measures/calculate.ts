import type { MeasureCatalogue, MeasureDef, MeasureValues } from './types';

/** Scope used for measures that are reported once per facility instead of once per worker category. */
export const FACILITY_SCOPE = 'facility';
const HEADCOUNT_ID = 'headcount';

export const round2 = (value: number): number => Math.round((Number.isFinite(value) ? value : 0) * 100) / 100;
export const scopesFor = (def: MeasureDef, catalogue: MeasureCatalogue): string[] => (def.perCategory ? catalogue.categories.map((category) => category.id) : [FACILITY_SCOPE]);
export const inputMeasures = (catalogue: MeasureCatalogue): MeasureDef[] => catalogue.measures.filter((def) => def.kind === 'input');
export const sectionMeasures = (catalogue: MeasureCatalogue, sectionId: string): MeasureDef[] => catalogue.measures.filter((def) => def.section === sectionId);

const numberOr0 = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? value : 0);
const read = (values: MeasureValues, id: string, scope: string): number => numberOr0(values[id]?.[scope] ?? values[id]?.[FACILITY_SCOPE]);

/**
 * Fill in every computed measure from the entered ones. Pure: no UI, no storage.
 * Missing or non-numeric inputs count as 0. Results are rounded to 2 decimals.
 */
export function computeAll(entered: MeasureValues, catalogue: MeasureCatalogue): MeasureValues {
  const result: MeasureValues = {};
  for (const def of inputMeasures(catalogue)) result[def.id] = Object.fromEntries(scopesFor(def, catalogue).map((scope) => [scope, numberOr0(entered[def.id]?.[scope])]));
  for (const def of catalogue.measures) {
    if (def.kind !== 'computed' || !def.formula) continue;
    const { add, subtract = [] } = def.formula;
    result[def.id] = Object.fromEntries(scopesFor(def, catalogue).map((scope) => [scope,
      round2(add.reduce((sum, id) => sum + read(result, id, scope), 0) - subtract.reduce((sum, id) => sum + read(result, id, scope), 0))]));
  }
  return result;
}

/**
 * One facility-wide figure per measure. Headcounts are summed; every other measure is the average per worker across
 * categories, weighted by headcount (or a plain average of the filled categories when no headcount is given).
 */
export function facilityTotals(values: MeasureValues, catalogue: MeasureCatalogue): Record<string, number> {
  const headcounts = catalogue.categories.map((category) => read(values, HEADCOUNT_ID, category.id));
  const totalHeadcount = headcounts.reduce((sum, count) => sum + count, 0);
  const totals: Record<string, number> = {};
  for (const def of catalogue.measures) {
    const scopes = scopesFor(def, catalogue);
    const amounts = scopes.map((scope) => read(values, def.id, scope));
    if (!def.perCategory) totals[def.id] = amounts[0] ?? 0;
    else if (def.unit === 'count') totals[def.id] = round2(amounts.reduce((sum, amount) => sum + amount, 0));
    else if (totalHeadcount > 0) totals[def.id] = round2(amounts.reduce((sum, amount, index) => sum + amount * (headcounts[index] ?? 0), 0) / totalHeadcount);
    else { const filled = amounts.filter((amount) => amount !== 0); totals[def.id] = round2(filled.length ? filled.reduce((sum, amount) => sum + amount, 0) / filled.length : 0); }
  }
  return totals;
}
