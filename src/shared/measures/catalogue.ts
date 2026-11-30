import type { DocumentRequirement, MeasureCatalogue, MeasureDef } from './types';

/** The document kinds a template offers when it does not define its own. None is required. */
export const DEFAULT_DOCUMENTS: DocumentRequirement[] = [{ id: 'payroll', required: false }, { id: 'wage-policy', required: false }, { id: 'time-records', required: false }];

const input = (id: string, section: string, unit: MeasureDef['unit'], extra: Partial<MeasureDef> = {}): MeasureDef =>
  ({ id, section, kind: 'input', unit, labelKey: `measures.${id}`, perCategory: true, ...extra });
const computed = (id: string, section: string, unit: MeasureDef['unit'], formula: NonNullable<MeasureDef['formula']>): MeasureDef =>
  ({ id, section, kind: 'computed', unit, labelKey: `measures.${id}`, perCategory: true, formula });

/**
 * ILLUSTRATIVE template. The real list of measures and formulas comes from the partner's workbook during discovery.
 * To change what the wizard asks, edit this list: the wizard, validation, review and saved data all follow it.
 * Money values are monthly averages per worker; hours are monthly averages per worker.
 * Measures are listed in calculation order: a computed measure may only use measures listed before it.
 */
export const BUILT_IN_CATALOGUE: MeasureCatalogue = {
  id: 'illustrative-template',
  name: 'Illustrative template',
  version: '0.1.0',
  illustrative: true,
  documents: DEFAULT_DOCUMENTS,
  categories: [{ id: 'permanent' }, { id: 'temporary' }, { id: 'contractor' }],
  sections: [{ id: 'workers' }, { id: 'hours' }, { id: 'pay' }, { id: 'allowances' }, { id: 'inKind' }, { id: 'deductions' }],
  measures: [
    input('headcount', 'workers', 'count', { max: 100_000 }),
    input('regularHours', 'hours', 'hours', { max: 744 }),
    input('overtimeHours', 'hours', 'hours', { max: 744 }),
    computed('totalHours', 'hours', 'hours', { add: ['regularHours', 'overtimeHours'] }),
    input('baseWage', 'pay', 'currency'),
    input('overtimePay', 'pay', 'currency'),
    input('housingAllowance', 'allowances', 'currency'),
    input('transportAllowance', 'allowances', 'currency'),
    input('otherAllowance', 'allowances', 'currency'),
    input('bonuses', 'allowances', 'currency'),
    computed('grossPay', 'allowances', 'currency', { add: ['baseWage', 'overtimePay', 'housingAllowance', 'transportAllowance', 'otherAllowance', 'bonuses'] }),
    input('foodBenefit', 'inKind', 'currency'),
    input('accommodationBenefit', 'inKind', 'currency'),
    input('otherBenefit', 'inKind', 'currency'),
    computed('inKindTotal', 'inKind', 'currency', { add: ['foodBenefit', 'accommodationBenefit', 'otherBenefit'] }),
    input('incomeTax', 'deductions', 'currency'),
    input('socialSecurity', 'deductions', 'currency'),
    input('otherDeductions', 'deductions', 'currency'),
    computed('totalDeductions', 'deductions', 'currency', { add: ['incomeTax', 'socialSecurity', 'otherDeductions'] }),
    computed('netPay', 'deductions', 'currency', { add: ['grossPay'], subtract: ['totalDeductions'] }),
  ],
};
