import type { MeasureCatalogue, MeasureDef } from './types';

/** `key` is an i18n key under `quest.issue.` in the admin namespace. */
export interface CatalogueIssue { key: string; params?: Record<string, string | number>; }

export const MAX_CATEGORIES = 6;
export const MAX_SECTIONS = 12;
export const MAX_MEASURES = 150;
export const MAX_DOCUMENTS = 12;
export const DOCUMENT_ID = /^[a-z][a-z0-9-]{0,31}$/;
export const CATEGORY_ID = /^[a-z][a-z0-9]{0,23}$/;
export const SECTION_ID = /^[a-z][a-zA-Z0-9]{0,23}$/;
export const MEASURE_ID = /^[a-z][a-zA-Z0-9]{0,31}$/;

/**
 * The methodology engine reads these questions by id, so every template must define them.
 * Kinds are checked too, so a calculated figure cannot be replaced by a typed one by accident.
 */
export const REQUIRED_MEASURES: Array<{ id: string; kind?: MeasureDef['kind']; unit: MeasureDef['unit'] }> = [
  { id: 'headcount', kind: 'input', unit: 'count' },
  { id: 'grossPay', kind: 'computed', unit: 'currency' },
  { id: 'netPay', kind: 'computed', unit: 'currency' },
  { id: 'inKindTotal', unit: 'currency' },
];

const UNITS = ['count', 'hours', 'currency'];
const hasEnglish = (text: Record<string, string> | undefined): boolean => typeof text?.en === 'string' && text.en.trim() !== '';

/**
 * Check a template can be filled in, calculated and assessed. Pure. Returns every problem found, not just the first.
 * Calculated questions may only use questions listed before them (that is the order they are calculated in).
 */
export function validateCatalogue(catalogue: MeasureCatalogue): CatalogueIssue[] {
  const issues: CatalogueIssue[] = [];
  const add = (key: string, params?: CatalogueIssue['params']) => issues.push({ key, ...(params ? { params } : {}) });
  const { categories, sections, measures } = catalogue;

  if (categories.length === 0) add('noCategories');
  if (categories.length > MAX_CATEGORIES) add('tooManyCategories', { max: MAX_CATEGORIES });
  const categoryIds = new Set<string>();
  for (const category of categories) {
    if (!CATEGORY_ID.test(category.id)) add('badCategoryId', { id: category.id });
    else if (categoryIds.has(category.id)) add('duplicateId', { id: category.id });
    categoryIds.add(category.id);
    if (!hasEnglish(category.label)) add('categoryLabel', { id: category.id });
  }

  if (sections.length === 0) add('noSections');
  if (sections.length > MAX_SECTIONS) add('tooManySections', { max: MAX_SECTIONS });
  const sectionIds = new Set<string>();
  for (const section of sections) {
    if (!SECTION_ID.test(section.id)) add('badSectionId', { id: section.id });
    else if (sectionIds.has(section.id)) add('duplicateId', { id: section.id });
    sectionIds.add(section.id);
    if (!hasEnglish(section.title)) add('sectionTitle', { id: section.id });
    if (!measures.some((def) => def.section === section.id)) add('emptySection', { id: section.id });
  }

  if (measures.length > MAX_MEASURES) add('tooManyMeasures', { max: MAX_MEASURES });
  const seen = new Map<string, number>();
  measures.forEach((def, index) => {
    if (!MEASURE_ID.test(def.id)) add('badMeasureId', { id: def.id });
    else if (seen.has(def.id)) add('duplicateId', { id: def.id });
    seen.set(def.id, index);
    if (!sectionIds.has(def.section)) add('unknownSection', { id: def.id });
    if (!hasEnglish(def.labels)) add('measureLabel', { id: def.id });
    if (!UNITS.includes(def.unit)) add('badUnit', { id: def.id });
    if (def.max !== undefined && (!Number.isFinite(def.max) || def.max <= 0)) add('badMax', { id: def.id });
    if (def.kind === 'input') { if (def.formula) add('inputFormula', { id: def.id }); return; }
    if (def.kind !== 'computed') { add('badKind', { id: def.id }); return; }
    const { add: plus = [], subtract = [] } = def.formula ?? { add: [] };
    if (plus.length === 0) add('emptyFormula', { id: def.id });
    for (const ref of [...plus, ...subtract]) {
      const at = seen.get(ref);
      const target = measures.find((item) => item.id === ref);
      if (ref === def.id || at === undefined || at >= index || !target) add('formulaOrder', { id: def.id, ref });
      else if (!def.perCategory && target.perCategory) add('formulaScope', { id: def.id, ref });
    }
  });

  const documents = catalogue.documents ?? [];
  if (documents.length > MAX_DOCUMENTS) add('tooManyDocuments', { max: MAX_DOCUMENTS });
  const documentIds = new Set<string>();
  for (const doc of documents) {
    if (!DOCUMENT_ID.test(doc.id) || doc.id === 'other') add('badDocumentId', { id: doc.id });
    else if (documentIds.has(doc.id)) add('duplicateId', { id: doc.id });
    documentIds.add(doc.id);
    if (!hasEnglish(doc.label)) add('documentLabel', { id: doc.id });
  }

  for (const need of REQUIRED_MEASURES) {
    const def = measures.find((item) => item.id === need.id);
    if (!def) add('missingRequired', { id: need.id });
    else if ((need.kind && def.kind !== need.kind) || def.unit !== need.unit || !def.perCategory) add('wrongRequired', { id: need.id });
  }
  return issues;
}
