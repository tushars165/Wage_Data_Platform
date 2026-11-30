import type { FocusEvent } from 'react';
import type { FieldErrors, UseFormRegister } from 'react-hook-form';
import type { TFunction } from 'i18next';
import { FACILITY_SCOPE, categoryLabel, limitFor, measureLabel, type MeasureCatalogue, type MeasureDef, type MeasureValues } from '../../../shared/measures';
import type { WageReportFormValues } from '../types/wage-report-form';

export function currencyText(value: number, currency: string): string {
  try { return new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: 2 }).format(value); }
  catch { return `${value.toLocaleString()} ${currency}`; }
}

export function formatMeasure(def: MeasureDef, value: number, currency: string, t: TFunction<'supplier'>): string {
  if (def.unit === 'currency') return currencyText(value, currency);
  if (def.unit === 'hours') return `${value.toLocaleString()} ${t('hoursUnit')}`;
  return value.toLocaleString();
}

/** Key for `cellIssues`: measure id and scope. */
export const cellKey = (measureId: string, scope: string) => `${measureId}.${scope}`;

interface MeasureTableProps {
  catalogue: MeasureCatalogue;
  /** Active language code, for questions that carry their own wording. */
  language: string;
  measures: MeasureDef[];
  /** Every measure's value (entered and calculated), by measure id and scope. */
  computed: MeasureValues;
  /** Facility-wide figures, shown in the last column. */
  totals: Record<string, number>;
  currency: string;
  t: TFunction<'supplier'>;
  /** When given, entered measures render as inputs. Without it the table is read-only (review). */
  register?: UseFormRegister<WageReportFormValues>;
  errors?: FieldErrors<WageReportFormValues>;
  errorText?: (message: string | undefined) => string | null;
  /** Problems found by the report rules, by `cellKey`, already worded for the cell. */
  cellIssues?: Map<string, string>;
  /** Worker categories without workers: shown faded, with a note in the column heading. */
  mutedScopes?: Set<string>;
}

// Typing into a cell that shows 0 replaces the 0.
const selectOnFocus = (event: FocusEvent<HTMLInputElement>) => event.currentTarget.select();

/** One row per measure, one column per worker category. Entered measures are inputs, calculated ones are read-only. */
export function MeasureTable({ catalogue, language, measures, computed, totals, currency, t, register, errors, errorText, cellIssues, mutedScopes }: MeasureTableProps) {
  const categories = catalogue.categories;
  const categoryName = (id: string) => { const category = categories.find((item) => item.id === id); return category ? categoryLabel(category, language, t as never) : id; };
  const fieldErrors = errors?.values as Record<string, Record<string, { message?: string } | undefined> | undefined> | undefined;
  const problemFor = (def: MeasureDef, scope: string) => errorText?.(fieldErrors?.[def.id]?.[scope]?.message) ?? cellIssues?.get(cellKey(def.id, scope)) ?? null;
  const unitHint = (def: MeasureDef) => def.unit === 'currency' ? currency : def.unit === 'hours' ? t('hoursShort') : null;

  const cell = (def: MeasureDef, scope: string, label: string, isInput: boolean) => {
    const problem = problemFor(def, scope);
    const errorId = `err-${def.id}-${scope}`;
    if (!isInput || !register) return <>
      <output className={problem ? 'measure-output invalid' : 'measure-output'}>{formatMeasure(def, computed[def.id]?.[scope] ?? 0, currency, t)}</output>
      {problem && <small className="field-error" id={errorId}>{problem}</small>}
    </>;
    const unit = unitHint(def);
    return <>
      <span className={`measure-input${problem ? ' invalid' : ''}`}>
        <input type="number" min="0" max={limitFor(def)} step={def.unit === 'count' ? 1 : 0.01} inputMode={def.unit === 'count' ? 'numeric' : 'decimal'}
          aria-label={scope === FACILITY_SCOPE ? label : `${label}, ${categoryName(scope)}`} aria-invalid={problem ? true : undefined} aria-describedby={problem ? errorId : undefined}
          onFocus={selectOnFocus} {...register(`values.${def.id}.${scope}`, { valueAsNumber: true })} />
        {unit && <span className="measure-unit" aria-hidden="true">{unit}</span>}
      </span>
      {problem && <small className="field-error" id={errorId} role="alert">{problem}</small>}
    </>;
  };

  return <div className="measure-table-wrap"><table className="measure-table">
    <thead><tr><th scope="col">{t('measureColumn')}</th>{categories.map((category) => {
      const muted = mutedScopes?.has(category.id);
      return <th scope="col" key={category.id} className={muted ? 'is-muted' : undefined}>{categoryName(category.id)}{muted && <small className="measure-col-tag">{t('rules.noWorkersTag')}</small>}</th>;
    })}<th scope="col" className="measure-total-col">{t('facilityColumn')}</th></tr></thead>
    <tbody>{measures.map((def) => {
      const label = measureLabel(def, language, t as never);
      const isInput = def.kind === 'input' && !!register;
      return <tr key={def.id} className={def.kind === 'computed' ? 'is-computed' : undefined}>
        <th scope="row">{label}{def.kind === 'computed' && <small>{t('calculatedTag')}</small>}</th>
        {def.perCategory
          ? categories.map((category) => <td key={category.id} className={mutedScopes?.has(category.id) && !problemFor(def, category.id) ? 'is-muted' : undefined}>{cell(def, category.id, label, isInput)}</td>)
          : <td colSpan={categories.length}>{cell(def, FACILITY_SCOPE, label, isInput)}</td>}
        <td className="measure-total-col"><output>{formatMeasure(def, totals[def.id] ?? 0, currency, t)}</output></td>
      </tr>;
    })}</tbody>
  </table></div>;
}
