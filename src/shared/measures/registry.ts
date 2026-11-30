import { compareVersions, isVersion } from '../methodology/version';
import { getRecords } from '../services/records';
import type { MeasureCatalogue } from './types';
import { BUILT_IN_CATALOGUE } from './catalogue';
import { validateCatalogue } from './validate';

export const CUSTOM_CATALOGUE_ID = 'wage-template';

/**
 * Every published template: the built-in one plus those an admin published in the app.
 * Drafts are never listed. Malformed or invalid stored records are ignored rather than breaking the wizard.
 */
export function listCatalogues(): MeasureCatalogue[] {
  const published = getRecords('templateVersions').flatMap((record): MeasureCatalogue[] => {
    if (record.status !== 'published' || !isVersion(record.version)) return [];
    const catalogue: MeasureCatalogue = { id: CUSTOM_CATALOGUE_ID, name: record.name, version: record.version, illustrative: false, categories: record.categories, sections: record.sections, measures: record.measures, ...(record.documents ? { documents: record.documents } : {}) };
    return validateCatalogue(catalogue).length === 0 ? [catalogue] : [];
  });
  return [BUILT_IN_CATALOGUE, ...published].sort((a, b) => compareVersions(a.version, b.version));
}

export const findCatalogue = (version: string | undefined): MeasureCatalogue | undefined => listCatalogues().find((item) => item.version === version);

/** The template for a version. Unknown or missing versions fall back to the built-in one, so old data always opens. */
export const getCatalogue = (version: string | undefined): MeasureCatalogue => findCatalogue(version) ?? BUILT_IN_CATALOGUE;

/** The newest published template. */
export const getCurrentCatalogue = (): MeasureCatalogue => listCatalogues().at(-1) ?? BUILT_IN_CATALOGUE;

/** A report keeps the template it was started with; otherwise the cycle decides. */
export const catalogueFor = (source: { report?: { catalogueVersion?: string } | undefined; cycle?: { templateVersion?: string } | undefined }): MeasureCatalogue =>
  getCatalogue(source.report?.catalogueVersion ?? source.cycle?.templateVersion);
