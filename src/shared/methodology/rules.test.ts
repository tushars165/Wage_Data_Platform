import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BUILT_IN_METHODOLOGIES, getCurrentMethodology } from './registry';
import { createMethodology } from './rules';
import { FACILITY } from './types';

const scope = { grossPay: 1200, netPay: 950, overtimePay: 150, inKindTotal: 400 };
const assess = (params: Parameters<typeof createMethodology>[0]['params']) =>
  createMethodology({ id: 't', version: '1.0.0', descriptionKey: '', params }).assess({ benchmarkAmount: 1000, currency: 'EUR', scopes: { [FACILITY]: scope } }).facility;

describe('methodology rules', () => {
  it('2.0.0 is the current version and compares take-home pay for standard hours', () => {
    const current = getCurrentMethodology();
    assert.equal(current.version, '2.0.0');
    assert.deepEqual({ basis: current.params.wageBasis, overtime: current.params.excludeOvertime }, { basis: 'take-home', overtime: true });
    assert.equal(BUILT_IN_METHODOLOGIES.find((item) => item.version === '1.1.0')?.params.wageBasis, 'gross', 'older versions keep their rule');
  });

  it('take-home without overtime: net 950 − overtime 150 + in-kind capped at 250', () => {
    const result = assess({ nearBandPercent: 5, inKindCapPercentOfBenchmark: 25, wageBasis: 'take-home', excludeOvertime: true });
    assert.equal(result.cashWage, 800);
    assert.equal(result.overtimeExcluded, 150);
    assert.equal(result.inKindCounted, 250);
    assert.equal(result.countedWage, 1050);
    assert.equal(result.gapPercent, 5);
    assert.equal(result.status, 'above');
  });

  it('gross with overtime (the 1.1.0 rule) gives a higher counted wage for the same pay', () => {
    const result = assess({ nearBandPercent: 5, inKindCapPercentOfBenchmark: 25, wageBasis: 'gross', excludeOvertime: false });
    assert.equal(result.cashWage, 1200);
    assert.equal(result.countedWage, 1450);
  });

  it('never lets the overtime deduction push the cash wage below zero', () => {
    const result = createMethodology({ id: 't', version: '1.0.0', descriptionKey: '', params: { nearBandPercent: 5, inKindCapPercentOfBenchmark: 0, wageBasis: 'take-home', excludeOvertime: true } })
      .assess({ benchmarkAmount: 1000, currency: 'EUR', scopes: { [FACILITY]: { grossPay: 100, netPay: 50, overtimePay: 90, inKindTotal: 0 } } }).facility;
    assert.equal(result.cashWage, 0);
  });
});
