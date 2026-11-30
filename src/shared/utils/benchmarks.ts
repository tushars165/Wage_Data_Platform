import type { BenchmarkMatchLevel, RegionalBenchmark } from '../types';

/** Pure helpers for dated, regional living-wage benchmarks. All dates are ISO `YYYY-MM-DD` strings, compared as text. */
export type BenchmarkStatus = 'current' | 'upcoming' | 'expired';
export type BenchmarkMiss = 'no-country' | 'no-region' | 'no-period' | 'no-currency';
export type BenchmarkLookup =
  | { benchmark: RegionalBenchmark; level: BenchmarkMatchLevel; miss?: undefined }
  | { benchmark: null; level?: undefined; miss: BenchmarkMiss };

export const todayIso = (): string => new Date().toISOString().slice(0, 10);
export const placeKey = (value: string): string => value.trim().toLowerCase().replace(/\s+/g, ' ');

export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
export function addDays(value: string, days: number): string {
  const date = new Date(`${value}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
export const coversDate = (benchmark: RegionalBenchmark, date: string): boolean =>
  benchmark.effectiveFrom <= date && (benchmark.effectiveTo === null || date <= benchmark.effectiveTo);

export function benchmarkStatus(benchmark: RegionalBenchmark, today: string = todayIso()): BenchmarkStatus {
  if (benchmark.effectiveFrom > today) return 'upcoming';
  return coversDate(benchmark, today) ? 'current' : 'expired';
}

/**
 * Pick the benchmark for a place and a reference date.
 * 1. Same country, valid on the date, and (when given) in the report's currency.
 * 2. The facility's own region wins; otherwise the country-wide record (empty region).
 * A different region's figure is never borrowed: that would compare against the wrong cost of living.
 */
export function findBenchmark(benchmarks: RegionalBenchmark[], place: { country: string; region: string; currency?: string }, date: string): BenchmarkLookup {
  const inCountry = benchmarks.filter((item) => placeKey(item.country) === placeKey(place.country));
  if (inCountry.length === 0) return { benchmark: null, miss: 'no-country' };
  const inCurrency = place.currency ? inCountry.filter((item) => item.currency.toUpperCase() === place.currency?.toUpperCase()) : inCountry;
  if (inCurrency.length === 0) return { benchmark: null, miss: 'no-currency' };
  const covering = inCurrency.filter((item) => coversDate(item, date));
  if (covering.length === 0) return { benchmark: null, miss: 'no-period' };
  const latest = (items: RegionalBenchmark[]) => [...items].sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))[0];
  const regional = covering.filter((item) => item.region && placeKey(item.region) === placeKey(place.region));
  if (regional.length > 0) return { benchmark: latest(regional), level: 'region' };
  const countryWide = covering.filter((item) => !item.region);
  if (countryWide.length > 0) return { benchmark: latest(countryWide), level: 'country' };
  return { benchmark: null, miss: 'no-region' };
}

const rangeEnd = (item: { effectiveTo: string | null }) => item.effectiveTo ?? '9999-12-31';
/** The record of the same place whose dates intersect the candidate's, if any. */
export function findOverlap(existing: RegionalBenchmark[], candidate: Pick<RegionalBenchmark, 'country' | 'region' | 'effectiveFrom' | 'effectiveTo'>, ignoreId?: string): RegionalBenchmark | undefined {
  return existing.find((item) => item.id !== ignoreId && placeKey(item.country) === placeKey(candidate.country) && placeKey(item.region) === placeKey(candidate.region)
    && item.effectiveFrom <= rangeEnd(candidate) && candidate.effectiveFrom <= rangeEnd(item));
}
export const placeLabel = (item: { country: string; region: string }): string => item.region ? `${item.region}, ${item.country}` : item.country;
