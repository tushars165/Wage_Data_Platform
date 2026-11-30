import type { RegionalBenchmark } from '../shared/types';

const SAMPLE = 'Sample research partner (illustrative)';
/** Sample benchmarks. Regions with no record fall back to a country-wide record (see Portugal; Vietnam has none, so its other regions show as gaps), and a later record closes the earlier one (see Porto). */
export const regionalBenchmarks: RegionalBenchmark[] = [
  { id: 'bench-001', country: 'Portugal', region: 'Porto', currency: 'EUR', monthlyLivingWage: 1420, effectiveFrom: '2025-01-01', effectiveTo: '2026-12-31', source: SAMPLE, origin: 'sample', illustrative: true },
  { id: 'bench-002', country: 'Poland', region: 'Lodz', currency: 'PLN', monthlyLivingWage: 6200, effectiveFrom: '2025-01-01', effectiveTo: null, source: SAMPLE, origin: 'sample', illustrative: true },
  { id: 'bench-003', country: 'China', region: 'Shanghai', currency: 'CNY', monthlyLivingWage: 7800, effectiveFrom: '2025-01-01', effectiveTo: null, source: SAMPLE, origin: 'sample', illustrative: true },
  { id: 'bench-004', country: 'India', region: 'Tamil Nadu', currency: 'INR', monthlyLivingWage: 24500, effectiveFrom: '2025-01-01', effectiveTo: null, source: SAMPLE, origin: 'sample', illustrative: true },
  { id: 'bench-005', country: 'Vietnam', region: 'Ho Chi Minh City', currency: 'VND', monthlyLivingWage: 9400000, effectiveFrom: '2025-01-01', effectiveTo: null, source: SAMPLE, origin: 'sample', illustrative: true },
  { id: 'bench-006', country: 'South Africa', region: 'Western Cape', currency: 'ZAR', monthlyLivingWage: 9700, effectiveFrom: '2025-01-01', effectiveTo: null, source: SAMPLE, origin: 'sample', illustrative: true },
  { id: 'bench-007', country: 'Portugal', region: 'Porto', currency: 'EUR', monthlyLivingWage: 1510, effectiveFrom: '2027-01-01', effectiveTo: null, source: SAMPLE, notes: 'Next edition, not yet in force.', origin: 'sample', illustrative: true },
  { id: 'bench-008', country: 'Portugal', region: '', currency: 'EUR', monthlyLivingWage: 1380, effectiveFrom: '2025-01-01', effectiveTo: null, source: SAMPLE, notes: 'Country-wide figure, used for regions without their own record.', origin: 'sample', illustrative: true },
  { id: 'bench-009', country: 'Poland', region: '', currency: 'PLN', monthlyLivingWage: 5900, effectiveFrom: '2025-01-01', effectiveTo: null, source: SAMPLE, notes: 'Country-wide figure.', origin: 'sample', illustrative: true },
  { id: 'bench-010', country: 'China', region: '', currency: 'CNY', monthlyLivingWage: 7200, effectiveFrom: '2025-01-01', effectiveTo: null, source: SAMPLE, notes: 'Country-wide figure.', origin: 'sample', illustrative: true },
  { id: 'bench-011', country: 'India', region: '', currency: 'INR', monthlyLivingWage: 22000, effectiveFrom: '2025-01-01', effectiveTo: null, source: SAMPLE, notes: 'Country-wide figure.', origin: 'sample', illustrative: true },
  { id: 'bench-012', country: 'South Africa', region: '', currency: 'ZAR', monthlyLivingWage: 9200, effectiveFrom: '2025-01-01', effectiveTo: null, source: SAMPLE, notes: 'Country-wide figure.', origin: 'sample', illustrative: true },
];
