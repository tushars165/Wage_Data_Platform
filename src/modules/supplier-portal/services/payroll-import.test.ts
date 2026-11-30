import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BUILT_IN_CATALOGUE } from '../../../shared/measures/catalogue';
import { calculatePayroll, detectHeaderRow, headersOf, mergeSavedMapping, parseCsv, suggestMapping, toAmount, type Cell, type PayrollMapping } from './payroll-import';

const catalogue = BUILT_IN_CATALOGUE;

/** A typical export: a title row, a header, five workers, a totals row. */
const SHEET: Cell[][] = [
  ['Payroll March 2027 - Porto plant', null, null, null, null, null, null],
  ['Employee ID', 'Name', 'Employment type', 'Basic Salary', 'Overtime Pay', 'Meal allowance', 'Income tax', 'Hours worked'],
  ['E1', 'Ana', 'Permanent', 1000, 100, 50, -80, 160],
  ['E2', 'Bea', 'Permanent', '1,200.00', null, 50, '(90)', 168],
  ['E3', 'Caio', 'Temporary', '€900', 40, null, 0, 150],
  ['E4', 'Dan', 'Agency', 850, 0, 0, 0, 140],
  ['E5', 'Eve', 'Intern', 500, 0, 0, 0, 100],
  ['Total', null, null, 4450, 140, 100, -170, 718],
];

describe('payroll import', () => {
  it('reads amounts the way payroll systems write them', () => {
    assert.equal(toAmount('€1,234.50'), 1234.5);
    assert.equal(toAmount('1.234,50'), 1234.5);
    assert.equal(toAmount('1,234'), 1234);
    assert.equal(toAmount('1234,5'), 1234.5);
    assert.equal(toAmount('(120.00)'), -120);
    assert.equal(toAmount('-80'), -80);
    assert.equal(toAmount('1 234 RMB'), 1234);
    assert.equal(toAmount('n/a'), null);
    assert.equal(toAmount(null), null);
  });

  it('parses CSV with quotes and a semicolon separator', () => {
    const rows = parseCsv('﻿Name;Basic salary;Note\n"Lee, Ana";"1.200,00";"says ""hi"""\n\nBo;900;\n');
    assert.deepEqual(rows, [['Name', 'Basic salary', 'Note'], ['Lee, Ana', '1.200,00', 'says "hi"'], ['Bo', '900', null]]);
  });

  it('finds the header row below a title row, and suggests columns and categories', () => {
    const headerRow = detectHeaderRow(SHEET);
    assert.equal(headerRow, 1);
    const headers = headersOf(SHEET, headerRow);
    const mapping = suggestMapping(headers, SHEET, headerRow, catalogue);
    assert.equal(mapping.columns.baseWage, 'Basic Salary');
    assert.equal(mapping.columns.overtimePay, 'Overtime Pay');
    assert.equal(mapping.columns.foodBenefit, 'Meal allowance', 'meal beats the generic word allowance');
    assert.equal(mapping.columns.incomeTax, 'Income tax');
    assert.equal(mapping.columns.regularHours, 'Hours worked');
    assert.equal(Object.values(mapping.columns).includes('Employee ID'), false);
    assert.equal(mapping.categoryColumn, 'Employment type');
    assert.deepEqual(mapping.categoryValues, { Permanent: 'permanent', Temporary: 'temporary', Agency: 'contractor', Intern: '' });
  });

  it('suggests Chinese headers', () => {
    const rows: Cell[][] = [['工号', '姓名', '用工类型', '基本工资', '加班费', '伙食补贴', '社保', '出勤工时'], ['1', '王', '正式', 4000, 300, 200, 400, 174]];
    const mapping = suggestMapping(headersOf(rows, 0), rows, 0, catalogue);
    assert.equal(mapping.columns.baseWage, '基本工资');
    assert.equal(mapping.columns.overtimePay, '加班费');
    assert.equal(mapping.columns.foodBenefit, '伙食补贴');
    assert.equal(mapping.columns.socialSecurity, '社保');
    assert.equal(mapping.columns.regularHours, '出勤工时');
    assert.equal(mapping.categoryColumn, '用工类型');
    assert.equal(mapping.categoryValues['正式'], 'permanent');
  });

  it('turns worker rows into per-category headcount and monthly averages', () => {
    const headers = headersOf(SHEET, 1);
    const mapping = suggestMapping(headers, SHEET, 1, catalogue);
    const result = calculatePayroll(SHEET, 1, headers, mapping, catalogue);
    assert.deepEqual(result.workers, { permanent: 2, temporary: 1, contractor: 1 });
    assert.equal(result.values.headcount.permanent, 2);
    assert.equal(result.values.baseWage.permanent, 1100, '(1000 + 1200) / 2');
    assert.equal(result.values.overtimePay.permanent, 50, 'an empty cell counts as 0 for that worker');
    assert.equal(result.values.foodBenefit.permanent, 50);
    assert.equal(result.values.incomeTax.permanent, 85, 'negative deductions are read as amounts');
    assert.equal(result.values.regularHours.permanent, 164);
    assert.equal(result.values.baseWage.temporary, 900);
    assert.equal(result.values.baseWage.contractor, 850);
    assert.equal(result.skippedTotals, 1);
    assert.equal(result.skippedUnmapped, 1, 'the intern has no category and is left out');
    assert.equal(result.negatives, 2);
  });

  it('converts weekly figures to monthly and can put everyone in one category', () => {
    const headers = headersOf(SHEET, 1);
    const mapping: PayrollMapping = { ...suggestMapping(headers, SHEET, 1, catalogue), categoryColumn: null, defaultCategory: 'permanent', payPeriod: 'weekly' };
    const result = calculatePayroll(SHEET, 1, headers, mapping, catalogue);
    assert.equal(result.values.headcount.permanent, 5);
    assert.equal(result.values.baseWage.permanent, Math.round(((1000 + 1200 + 900 + 850 + 500) / 5) * (52 / 12) * 100) / 100);
    assert.equal(result.values.headcount.temporary, 0);
  });

  it('reuses a saved mapping where next cycle’s file has the same columns', () => {
    const headers = headersOf(SHEET, 1);
    const suggested = suggestMapping(headers, SHEET, 1, catalogue);
    const saved: PayrollMapping = { ...suggested, columns: { baseWage: 'Basic Salary', bonuses: 'Column that is gone' }, payPeriod: 'fortnightly', categoryValues: { Intern: 'temporary' } };
    const merged = mergeSavedMapping(saved, suggested, headers);
    assert.equal(merged.payPeriod, 'fortnightly');
    assert.equal(merged.columns.bonuses, undefined, 'a column missing from this file is dropped');
    assert.equal(merged.columns.overtimePay, 'Overtime Pay', 'gaps are filled from the suggestion');
    assert.equal(merged.categoryValues.Intern, 'temporary');
  });
});
