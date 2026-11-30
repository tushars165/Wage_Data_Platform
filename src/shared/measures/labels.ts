import { DEFAULT_DOCUMENTS } from './catalogue';
import type { DocumentRequirement, LocalizedText, MeasureCatalogue, MeasureCategory, MeasureDef, MeasureSection } from './types';

type Translate = (key: string, options?: Record<string, unknown>) => string;

/** The text for a language, falling back to the base language, then English, then any text that exists. */
export function pickText(text: LocalizedText | undefined, language: string): string | undefined {
  if (!text) return undefined;
  const base = language.split('-')[0] ?? language;
  return [text[language], text[base], text.en, ...Object.values(text)].find((value) => typeof value === 'string' && value.trim() !== '');
}

/** Built-in questions use translation keys; questions created in the app carry their own wording. */
export const measureLabel = (def: MeasureDef, language: string, t: Translate): string => pickText(def.labels, language) ?? t(def.labelKey);
export const categoryLabel = (category: MeasureCategory, language: string, t: Translate): string => pickText(category.label, language) ?? t(`workerTypes.${category.id}`, { defaultValue: category.id });
export const sectionTitle = (section: MeasureSection, language: string, t: Translate): string => pickText(section.title, language) ?? t(`measureSections.${section.id}.title`, { defaultValue: section.id });
export const sectionHint = (section: MeasureSection, language: string, t: Translate): string => pickText(section.hint, language) ?? t(`measureSections.${section.id}.hint`, { defaultValue: '' });

/** Label of a category id within a catalogue, for screens that only have the id (charts, exports). */
export function categoryLabelById(catalogue: MeasureCatalogue, id: string, language: string, t: Translate): string {
  const category = catalogue.categories.find((item) => item.id === id);
  return category ? categoryLabel(category, language, t) : id;
}

/** Id of the always-available fallback document kind. It is never required and not set in templates. */
export const OTHER_DOCUMENT = 'other';

/** The document kinds a template asks for (its own list, or the defaults), without the fallback "Other". */
export const documentTypes = (catalogue: MeasureCatalogue): DocumentRequirement[] => catalogue.documents ?? DEFAULT_DOCUMENTS;

/** Name of a document kind. Unknown ids (for example from an older report) show as they are. */
export function documentLabel(id: string, catalogue: MeasureCatalogue, language: string, t: Translate): string {
  const found = documentTypes(catalogue).find((item) => item.id === id);
  return pickText(found?.label, language) ?? t(`docCategories.${id}`, { defaultValue: id });
}
