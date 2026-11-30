import { z } from 'zod';
import { inputMeasures, scopesFor, sectionMeasures, type MeasureCatalogue, type MeasureDef, type MeasureValues } from '../../../shared/measures';

/** What the wizard form holds. `values` holds only entered measures; computed ones are derived on screen and when saving. */
export interface WageReportFormValues { assignmentId: string; currency: string; values: MeasureValues; }

const amount = z.number({ error: 'validation.requiredNumber' }).finite().min(0, 'validation.nonNegative').max(50_000_000, 'validation.maxAmount');
const headcount = z.number({ error: 'validation.requiredNumber' }).int('validation.wholeNumber').min(0, 'validation.nonNegative').max(100_000, 'validation.maxHeadcount');
const hours = z.number({ error: 'validation.requiredNumber' }).finite().min(0, 'validation.nonNegative').max(744, 'validation.maxHours');

const schemaFor = (def: MeasureDef) => {
  const base = def.unit === 'count' ? headcount : def.unit === 'hours' ? hours : amount;
  // A question's own limit (set by the admin who wrote it) can only tighten the default one.
  return def.max !== undefined ? base.refine((value) => value <= def.max!, 'validation.maxAmount') : base;
};

const schemas = new Map<string, z.ZodType<WageReportFormValues, WageReportFormValues>>();

/** Validation built from a template, so adding a question there also adds its validation. Cached per template version. */
export function buildFormSchema(catalogue: MeasureCatalogue): z.ZodType<WageReportFormValues, WageReportFormValues> {
  const key = `${catalogue.id}@${catalogue.version}`;
  const cached = schemas.get(key);
  if (cached) return cached;
  const shape = Object.fromEntries(inputMeasures(catalogue).map((def) => [def.id, z.object(Object.fromEntries(scopesFor(def, catalogue).map((scope) => [scope, schemaFor(def)])))]));
  const schema = z.object({ assignmentId: z.string().min(1, 'validation.assignmentRequired'), currency: z.string().length(3), values: z.object(shape) }) as unknown as z.ZodType<WageReportFormValues, WageReportFormValues>;
  schemas.set(key, schema);
  return schema;
}

export const emptyMeasureValues = (catalogue: MeasureCatalogue): MeasureValues =>
  Object.fromEntries(inputMeasures(catalogue).map((def) => [def.id, Object.fromEntries(scopesFor(def, catalogue).map((scope) => [scope, 0]))]));

export const emptyFormValues = (catalogue: MeasureCatalogue): WageReportFormValues => ({ assignmentId: '', currency: 'USD', values: emptyMeasureValues(catalogue) });

/** Form field paths to validate before leaving a section's step. */
export const sectionFieldPaths = (catalogue: MeasureCatalogue, sectionId: string): string[] =>
  sectionMeasures(catalogue, sectionId).filter((def) => def.kind === 'input').flatMap((def) => scopesFor(def, catalogue).map((scope) => `values.${def.id}.${scope}`));
