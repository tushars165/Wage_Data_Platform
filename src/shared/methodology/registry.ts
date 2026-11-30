import { getRecords } from '../services/records';
import { createMethodology } from './rules';
import type { MethodologyVersionRecord } from '../types';
import type { Methodology, MethodologyParams } from './types';
import { compareVersions, isVersion } from './version';

export const ILLUSTRATIVE_METHODOLOGY_ID = 'illustrative-wage-gap';

/**
 * Versions that ship with the app. They are published and cannot be edited.
 * ILLUSTRATIVE: the partner's verified methodology replaces these during discovery.
 */
export const BUILT_IN_METHODOLOGIES: Methodology[] = [
  createMethodology({ id: ILLUSTRATIVE_METHODOLOGY_ID, version: '1.0.0', descriptionKey: 'methodology.versions.v100', params: { nearBandPercent: 5, inKindCapPercentOfBenchmark: 0, wageBasis: 'gross', excludeOvertime: false } }),
  createMethodology({ id: ILLUSTRATIVE_METHODOLOGY_ID, version: '1.1.0', descriptionKey: 'methodology.versions.v110', params: { nearBandPercent: 5, inKindCapPercentOfBenchmark: 25, wageBasis: 'gross', excludeOvertime: false } }),
  // What workers take home for standard hours: net pay without overtime, plus in-kind benefits up to 25% of the benchmark.
  createMethodology({ id: ILLUSTRATIVE_METHODOLOGY_ID, version: '2.0.0', descriptionKey: 'methodology.versions.v200', params: { nearBandPercent: 5, inKindCapPercentOfBenchmark: 25, wageBasis: 'take-home', excludeOvertime: true } }),
];

/** A stored version's parameters. Versions saved before the wage basis existed compared gross pay with overtime. */
export const paramsOfRecord = (record: MethodologyVersionRecord): MethodologyParams => ({
  nearBandPercent: record.nearBandPercent, inKindCapPercentOfBenchmark: record.inKindCapPercent,
  wageBasis: record.wageBasis ?? 'gross', excludeOvertime: record.excludeOvertime ?? false,
});

/** Used for results saved before versions were recorded. Identical to the original "gross wage vs benchmark ±5%" rule. */
export const LEGACY_METHODOLOGY = BUILT_IN_METHODOLOGIES[0]!;

const validParams = (params: MethodologyParams): boolean =>
  Number.isFinite(params.nearBandPercent) && params.nearBandPercent >= 0 && params.nearBandPercent <= 50
  && Number.isFinite(params.inKindCapPercentOfBenchmark) && params.inKindCapPercentOfBenchmark >= 0 && params.inKindCapPercentOfBenchmark <= 100;

/**
 * Every published version: built-in ones plus those an admin published in the app.
 * Drafts are never listed, so they can never be used for an assessment. Malformed stored records are ignored.
 */
export function listMethodologies(): Methodology[] {
  const published = getRecords('methodologyVersions').flatMap((record) => {
    const params = paramsOfRecord(record);
    if (record.status !== 'published' || !isVersion(record.version) || !validParams(params)) return [];
    return [createMethodology({ id: record.methodologyId, version: record.version, descriptionKey: 'methodology.versions.custom', description: record.notes, params })];
  });
  return [...BUILT_IN_METHODOLOGIES, ...published];
}

export function getMethodology(id: string | undefined, version: string | undefined): Methodology | undefined {
  return listMethodologies().find((item) => item.id === (id ?? ILLUSTRATIVE_METHODOLOGY_ID) && item.version === version);
}

/** The version new submissions are assessed with: the newest published version. */
export function getCurrentMethodology(): Methodology {
  return listMethodologies().filter((item) => item.id === ILLUSTRATIVE_METHODOLOGY_ID).sort((a, b) => compareVersions(b.version, a.version))[0] ?? LEGACY_METHODOLOGY;
}
