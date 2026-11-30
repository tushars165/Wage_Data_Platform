import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BUILT_IN_CATALOGUE } from './catalogue';
import { checkMeasureEntries, checkMeasureNumbers } from './rules';
import type { MeasureValues } from './types';

const catalogue = BUILT_IN_CATALOGUE;
/** A complete answer for permanent workers only. */
const valid = (): MeasureValues => ({
  headcount: { permanent: 120, temporary: 0, contractor: 0 },
  regularHours: { permanent: 168, temporary: 0, contractor: 0 },
  overtimeHours: { permanent: 12, temporary: 0, contractor: 0 },
  baseWage: { permanent: 1400, temporary: 0, contractor: 0 },
  overtimePay: { permanent: 90, temporary: 0, contractor: 0 },
  incomeTax: { permanent: 120, temporary: 0, contractor: 0 },
});
const codes = (values: MeasureValues) => checkMeasureEntries(values, catalogue).map((issue) => `${issue.code}:${issue.measureId}:${issue.scope}`);

describe('wage report entry rules', () => {
  it('accepts a complete report', () => {
    assert.deepEqual(codes(valid()), []);
  });

  it('needs at least one worker category with workers', () => {
    assert.deepEqual(codes({}), ['no-workers:headcount:permanent']);
  });

  it('needs hours and pay for every category that has workers', () => {
    const values = valid();
    values.headcount!.temporary = 30;
    assert.deepEqual(codes(values), ['hours-missing:regularHours:temporary', 'pay-missing:baseWage:temporary']);
  });

  it('refuses answers for a category without workers', () => {
    const values = valid();
    values.baseWage!.contractor = 900;
    assert.deepEqual(codes(values), ['values-without-workers:baseWage:contractor']);
  });

  it('keeps hours within a month and deductions within gross pay', () => {
    const values = valid();
    values.regularHours!.permanent = 700;
    values.overtimeHours!.permanent = 100;
    values.incomeTax!.permanent = 5000;
    assert.deepEqual(codes(values), ['hours-over-month:regularHours:permanent', 'hours-over-month:overtimeHours:permanent', 'deductions-exceed-pay:netPay:permanent']);
  });

  it('checks single numbers: negative, too large, fractional headcount, not a number', () => {
    const issues = checkMeasureNumbers({ headcount: { permanent: 2.5 }, baseWage: { permanent: -1 }, bonuses: { permanent: 1e12 }, overtimePay: { permanent: Number.NaN } }, catalogue);
    assert.deepEqual(issues.map((issue) => `${issue.code}:${issue.measureId}`), ['not-whole:headcount', 'negative:baseWage', 'invalid-number:overtimePay', 'too-large:bonuses']);
  });

  it('points every issue at the step (section) it belongs to', () => {
    const issues = checkMeasureEntries({ headcount: { permanent: 5 } }, catalogue);
    assert.deepEqual(issues.map((issue) => issue.section), ['hours', 'pay']);
  });
});
