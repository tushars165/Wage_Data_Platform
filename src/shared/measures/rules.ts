import { FACILITY_SCOPE, computeAll, inputMeasures, scopesFor } from './calculate';
import type { MeasureCatalogue, MeasureDef, MeasureValues } from './types';

/**
 * Rules that relate the answers of a wage report to each other, for any template. Pure, so the wizard (inline errors,
 * blocking "Continue" and "Submit") and the server (refusing a bad submission) run the same checks.
 *
 * - `invalid-number`, `negative`, `too-large`, `not-whole`: a single answer is not a usable number. Checked on every save.
 * - The others need the report as a whole and are checked before a step is left and when the report is submitted.
 *
 * Every issue names the question (`measureId`) and worker category (`scope`) to point at, and the template section
 * (wizard step) it belongs to. Texts live in the supplier namespace under `rules.<code>`.
 */
export type MeasureRuleCode =
  | 'invalid-number' | 'negative' | 'too-large' | 'not-whole'
  | 'no-workers' | 'values-without-workers' | 'hours-missing' | 'hours-over-month' | 'pay-missing' | 'deductions-exceed-pay';

export interface MeasureIssue { code: MeasureRuleCode; measureId: string; scope: string; section: string; params?: Record<string, number>; }

/** Upper limits when a question does not set its own. Hours: the most a month can have (31 × 24). */
export const DEFAULT_LIMITS = { count: 100_000, hours: 744, currency: 50_000_000 } as const;
export const HOURS_IN_MONTH = 744;

const HEADCOUNT = 'headcount';
const GROSS_PAY = 'grossPay';
const NET_PAY = 'netPay';

export const limitFor = (def: MeasureDef): number => Math.min(def.max ?? Number.POSITIVE_INFINITY, DEFAULT_LIMITS[def.unit]);

/** Checks single answers: a finite number, not negative, within the question's limit, whole for counts. */
export function checkMeasureNumbers(entered: MeasureValues | undefined, catalogue: MeasureCatalogue): MeasureIssue[] {
  const issues: MeasureIssue[] = [];
  for (const def of inputMeasures(catalogue)) {
    for (const scope of scopesFor(def, catalogue)) {
      const value = entered?.[def.id]?.[scope];
      if (value === undefined) continue;
      const at = { measureId: def.id, scope, section: def.section };
      if (typeof value !== 'number' || !Number.isFinite(value)) issues.push({ code: 'invalid-number', ...at });
      else if (value < 0) issues.push({ code: 'negative', ...at });
      else if (value > limitFor(def)) issues.push({ code: 'too-large', ...at, params: { max: limitFor(def) } });
      else if (def.unit === 'count' && !Number.isInteger(value)) issues.push({ code: 'not-whole', ...at });
    }
  }
  return issues;
}

/**
 * Checks the report as a whole (it runs the number checks too). For each worker category with workers, hours and pay
 * must be entered, hours must fit in a month, and deductions cannot exceed gross pay. A category without workers
 * cannot have other answers. At least one category must have workers.
 */
export function checkMeasureEntries(entered: MeasureValues | undefined, catalogue: MeasureCatalogue): MeasureIssue[] {
  const issues = checkMeasureNumbers(entered, catalogue);
  const values = computeAll(entered ?? {}, catalogue);
  const byId = new Map(catalogue.measures.map((def) => [def.id, def]));
  const headcountDef = byId.get(HEADCOUNT);
  if (!headcountDef) return issues;
  const read = (id: string, scope: string) => values[id]?.[scope] ?? 0;
  const inputs = inputMeasures(catalogue).filter((def) => def.perCategory && def.id !== HEADCOUNT);
  const hoursInputs = inputs.filter((def) => def.unit === 'hours');
  // The first entered question behind gross pay (the base wage in the built-in template): where "enter pay" points.
  const firstPayInput = firstInputBehind(GROSS_PAY, byId);

  const withWorkers = catalogue.categories.filter((category) => read(HEADCOUNT, category.id) > 0);
  if (withWorkers.length === 0) {
    const first = catalogue.categories[0];
    issues.push({ code: 'no-workers', measureId: HEADCOUNT, scope: first?.id ?? FACILITY_SCOPE, section: headcountDef.section });
  }

  for (const category of catalogue.categories) {
    const scope = category.id;
    if (read(HEADCOUNT, scope) <= 0) {
      for (const def of inputs) if (read(def.id, scope) !== 0) issues.push({ code: 'values-without-workers', measureId: def.id, scope, section: def.section });
      continue;
    }
    if (hoursInputs.length > 0) {
      const hours = hoursInputs.reduce((sum, def) => sum + read(def.id, scope), 0);
      if (hours <= 0) issues.push({ code: 'hours-missing', measureId: hoursInputs[0]!.id, scope, section: hoursInputs[0]!.section });
      else if (hours > HOURS_IN_MONTH) for (const def of hoursInputs) if (read(def.id, scope) > 0) issues.push({ code: 'hours-over-month', measureId: def.id, scope, section: def.section, params: { max: HOURS_IN_MONTH } });
    }
    if (firstPayInput && read(GROSS_PAY, scope) <= 0) issues.push({ code: 'pay-missing', measureId: firstPayInput.id, scope, section: firstPayInput.section });
    const net = byId.get(NET_PAY);
    if (net && read(GROSS_PAY, scope) > 0 && read(NET_PAY, scope) < 0) issues.push({ code: 'deductions-exceed-pay', measureId: NET_PAY, scope, section: net.section });
  }
  return issues;
}

/** The first entered question a calculated one is built from, following its formula's `add` list. */
function firstInputBehind(id: string, byId: Map<string, MeasureDef>, seen = new Set<string>()): MeasureDef | undefined {
  const def = byId.get(id);
  if (!def || seen.has(id)) return undefined;
  if (def.kind === 'input') return def;
  seen.add(id);
  for (const ref of def.formula?.add ?? []) {
    const found = firstInputBehind(ref, byId, seen);
    if (found) return found;
  }
  return undefined;
}
