import i18n from '../../../shared/i18n';
import { BUILT_IN_CATALOGUE, CUSTOM_CATALOGUE_ID, MAX_CATEGORIES, MAX_DOCUMENTS, MAX_MEASURES, MAX_SECTIONS, documentTypes, getCurrentCatalogue, inputMeasures, listCatalogues, validateCatalogue, type CatalogueIssue, type DocumentRequirement, type LocalizedText, type MeasureCatalogue, type MeasureCategory, type MeasureDef, type MeasureSection } from '../../../shared/measures';
import { compareVersions } from '../../../shared/methodology/version';
import { getRecords, saveRecords } from '../../../shared/services/records';
import type { TemplateVersionRecord, User } from '../../../shared/types';
import { logAdminActivity, nextId } from './admin-data.service';
import '../../supplier-portal/i18n'; // registers the `supplier` texts used to name the built-in questions

export const TEMPLATE_JSON_FORMAT = 'wage-template-v1';
/** The name this file format had before templates were renamed. Files in it are still accepted. */
const LEGACY_JSON_FORMAT = 'wage-questionnaire-v1';
export const MAX_JSON_BYTES = 500_000;
const LANGUAGES = ['en', 'zh-CN'] as const;

/** The editable content of a template version. */
export interface TemplateDraft { version: string; name: string; notes: string; categories: MeasureCategory[]; sections: MeasureSection[]; measures: MeasureDef[]; documents: DocumentRequirement[]; }
export type Outcome<T = object> = ({ ok: true } & T) | { ok: false; error: string };
export type DraftFieldErrors = Partial<Record<'version' | 'name', string>>;

export interface TemplateRow {
  key: string;
  record?: TemplateVersionRecord;
  catalogue: MeasureCatalogue;
  version: string;
  status: 'draft' | 'published';
  builtIn: boolean;
  name: string;
  notes: string;
  questions: number;
  usedByCycles: number;
  usedByReports: number;
  createdBy?: string;
  createdAt?: string;
  publishedBy?: string;
  publishedAt?: string;
  isCurrent: boolean;
}

const stored = (): TemplateVersionRecord[] => getRecords('templateVersions');
const BUILT_IN_VERSION = BUILT_IN_CATALOGUE.version;

export function getTemplateRows(): TemplateRow[] {
  const cycles = getRecords('reportingCycles');
  const reports = getRecords('wageReports');
  const current = getCurrentCatalogue();
  const count = (version: string) => ({
    usedByCycles: cycles.filter((cycle) => (cycle.templateVersion ?? BUILT_IN_VERSION) === version).length,
    usedByReports: reports.filter((report) => report.measureValues && (report.catalogueVersion ?? BUILT_IN_VERSION) === version).length,
  });
  const builtIn: TemplateRow = { key: `built-in:${BUILT_IN_VERSION}`, catalogue: BUILT_IN_CATALOGUE, version: BUILT_IN_VERSION, status: 'published', builtIn: true, name: BUILT_IN_CATALOGUE.name ?? BUILT_IN_CATALOGUE.id, notes: '',
    questions: inputMeasures(BUILT_IN_CATALOGUE).length, ...count(BUILT_IN_VERSION), isCurrent: current.version === BUILT_IN_VERSION };
  const created = stored().map((record): TemplateRow => ({ key: record.id, record, catalogue: { id: CUSTOM_CATALOGUE_ID, name: record.name, version: record.version, illustrative: false, categories: record.categories, sections: record.sections, measures: record.measures, ...(record.documents ? { documents: record.documents } : {}) },
    version: record.version, status: record.status, builtIn: false, name: record.name, notes: record.notes, questions: record.measures.filter((def) => def.kind === 'input').length, ...(record.status === 'published' ? count(record.version) : { usedByCycles: 0, usedByReports: 0 }),
    createdBy: record.createdBy, createdAt: record.createdAt, ...(record.publishedBy ? { publishedBy: record.publishedBy } : {}), ...(record.publishedAt ? { publishedAt: record.publishedAt } : {}), isCurrent: record.status === 'published' && current.version === record.version }));
  // Newest created version first; the built-in template (no creation date) last.
  return [...created.sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? '') || compareVersions(b.version, a.version)), builtIn];
}

const latestPublishedVersion = (): string => listCatalogues().at(-1)?.version ?? BUILT_IN_VERSION;

export function suggestTemplateVersion(): string {
  const all = [...stored().map((item) => item.version), BUILT_IN_VERSION].sort(compareVersions);
  const [major = '0', minor = '1'] = (all.at(-1) ?? BUILT_IN_VERSION).split('.');
  return `${major}.${Number(minor) + 1}.0`;
}

/** Version and name are required to save a draft. The questions themselves are checked at publish time, so work in progress can be saved. */
export function validateDraftFields(draft: TemplateDraft, ignoreId?: string): DraftFieldErrors {
  const errors: DraftFieldErrors = {};
  const version = draft.version.trim();
  if (!/^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(version)) errors.version = 'meth.errVersionFormat';
  else if ([...stored().filter((item) => item.id !== ignoreId).map((item) => item.version), BUILT_IN_VERSION].includes(version)) errors.version = 'meth.errVersionExists';
  else if (compareVersions(version, latestPublishedVersion()) <= 0) errors.version = 'meth.errNotNewer';
  if (!draft.name.trim()) errors.name = 'required';
  else if (draft.name.trim().length > 80) errors.name = 'nameLength';
  return errors;
}

/** Problems that would stop this draft being published. Empty means it can be published. */
export const draftIssues = (draft: TemplateDraft): CatalogueIssue[] => validateCatalogue({ id: CUSTOM_CATALOGUE_ID, version: draft.version || '0.0.0', illustrative: false, categories: draft.categories, sections: draft.sections, measures: draft.measures, documents: draft.documents });

export function saveTemplateDraft(actor: User, draft: TemplateDraft, options: { id?: string; basedOnVersion?: string } = {}): Outcome<{ record: TemplateVersionRecord }> {
  const rows = stored();
  const previous = options.id ? rows.find((item) => item.id === options.id) : undefined;
  if (options.id && (!previous || previous.status !== 'draft')) return { ok: false, error: 'meth.errNotDraft' };
  if (Object.keys(validateDraftFields(draft, options.id)).length > 0) return { ok: false, error: 'meth.errInvalid' };
  const now = new Date().toISOString();
  const basedOn = previous?.basedOnVersion ?? options.basedOnVersion;
  const record: TemplateVersionRecord = { id: previous?.id ?? nextId('quest', rows.map((item) => item.id)), version: draft.version.trim(), status: 'draft', name: draft.name.trim(), notes: draft.notes.trim(), categories: draft.categories, sections: draft.sections, measures: draft.measures, documents: draft.documents,
    ...(basedOn ? { basedOnVersion: basedOn } : {}), createdBy: previous?.createdBy ?? actor.id, createdAt: previous?.createdAt ?? now, updatedAt: now };
  if (!saveRecords('templateVersions', previous ? rows.map((item) => (item.id === record.id ? record : item)) : [...rows, record])) return { ok: false, error: 'browserStorageError' };
  logAdminActivity(actor, previous ? 'template-updated' : 'template-created', 'template', record.id, `${previous ? 'Updated' : 'Created'} draft template ${record.name} ${record.version}`);
  return { ok: true, record };
}

export function deleteTemplateDraft(actor: User, id: string): Outcome {
  const rows = stored();
  const target = rows.find((item) => item.id === id);
  if (!target || target.status !== 'draft') return { ok: false, error: 'meth.errNotDraft' };
  if (!saveRecords('templateVersions', rows.filter((item) => item.id !== id))) return { ok: false, error: 'browserStorageError' };
  logAdminActivity(actor, 'template-deleted', 'template', id, `Deleted draft template ${target.name} ${target.version}`);
  return { ok: true };
}

/** Publish a draft: it must pass every check, and from then on it cannot change. It becomes selectable when creating a reporting cycle. */
export function publishTemplate(actor: User, id: string): Outcome {
  const rows = stored();
  const target = rows.find((item) => item.id === id);
  if (!target || target.status !== 'draft') return { ok: false, error: 'meth.errNotDraft' };
  if (draftIssues({ version: target.version, name: target.name, notes: target.notes, categories: target.categories, sections: target.sections, measures: target.measures, documents: target.documents ?? [] }).length > 0) return { ok: false, error: 'quest.errNotReady' };
  if (compareVersions(target.version, latestPublishedVersion()) <= 0) return { ok: false, error: 'meth.errNotNewer' };
  const now = new Date().toISOString();
  if (!saveRecords('templateVersions', rows.map((item) => (item.id === id ? { ...target, status: 'published' as const, updatedAt: now, publishedBy: actor.id, publishedAt: now } : item)))) return { ok: false, error: 'browserStorageError' };
  logAdminActivity(actor, 'template-published', 'template', id, `Published template ${target.name} ${target.version}`);
  return { ok: true };
}

// ---------- copying and JSON ----------

/** The built-in template names its questions with translation keys. A copy needs the words themselves, in each supported language. */
export function materialize(catalogue: MeasureCatalogue): MeasureCatalogue {
  const text = (key: string, options?: Record<string, unknown>): LocalizedText => Object.fromEntries(LANGUAGES.map((language) => [language, String(i18n.getFixedT(language, 'supplier')(key, options as never))]));
  const hasHint = (id: string) => i18n.exists(`measureSections.${id}.hint`, { ns: 'supplier', lng: 'en' });
  return {
    ...catalogue,
    categories: catalogue.categories.map((category) => ({ id: category.id, label: category.label ?? text(`workerTypes.${category.id}`, { defaultValue: category.id }) })),
    sections: catalogue.sections.map((section) => ({ id: section.id, title: section.title ?? text(`measureSections.${section.id}.title`, { defaultValue: section.id }), ...(section.hint ?? hasHint(section.id) ? { hint: section.hint ?? text(`measureSections.${section.id}.hint`) } : {}) })),
    measures: catalogue.measures.map((def) => ({ ...def, labels: def.labels ?? text(def.labelKey, { defaultValue: def.id }) })),
    documents: documentTypes(catalogue).map((doc) => ({ id: doc.id, required: doc.required, label: doc.label ?? text(`docCategories.${doc.id}`, { defaultValue: doc.id }) })),
  };
}

export const draftFromCatalogue = (catalogue: MeasureCatalogue, version: string, name: string, notes = ''): TemplateDraft => {
  const full = materialize(catalogue);
  return { version, name, notes, categories: structuredClone(full.categories), sections: structuredClone(full.sections), measures: full.measures.map((def) => ({ ...structuredClone(def), labelKey: `measures.${def.id}` })), documents: structuredClone(full.documents ?? []) };
};

/** The JSON a template is shared as. It contains only the form's definition, no report data. */
export function templateToJson(catalogue: MeasureCatalogue): string {
  const full = materialize(catalogue);
  return JSON.stringify({ format: TEMPLATE_JSON_FORMAT, name: full.name ?? full.id, version: full.version, categories: full.categories, sections: full.sections, measures: full.measures.map(({ labelKey: _labelKey, ...rest }) => rest), documents: full.documents ?? [] }, null, 2);
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const str = (value: unknown, max: number): string => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const LANGUAGE_CODE = /^[A-Za-z]{2,3}(-[A-Za-z]{2,4})?$/;

function localized(value: unknown): LocalizedText | undefined {
  if (!isRecord(value)) return undefined;
  const entries = Object.entries(value).filter(([key, text]) => LANGUAGE_CODE.test(key) && typeof text === 'string' && text.trim() !== '').slice(0, 8).map(([key, text]) => [key, String(text).trim().slice(0, 200)] as const);
  return entries.length > 0 ? Object.fromEntries(entries) : undefined;
}

/**
 * Read a template JSON. Only known fields are copied, and sizes are limited, so unexpected content cannot get into the template.
 * The result still has to pass `draftIssues` before it can be published.
 */
export function parseTemplateJson(text: string): Outcome<{ draft: TemplateDraft }> {
  if (text.length > MAX_JSON_BYTES) return { ok: false, error: 'quest.jsonTooBig' };
  let data: unknown;
  try { data = JSON.parse(text); } catch { return { ok: false, error: 'quest.jsonInvalid' }; }
  if (!isRecord(data) || (data.format !== TEMPLATE_JSON_FORMAT && data.format !== LEGACY_JSON_FORMAT) || !Array.isArray(data.categories) || !Array.isArray(data.sections) || !Array.isArray(data.measures)) return { ok: false, error: 'quest.jsonFormat' };
  if (data.categories.length > MAX_CATEGORIES * 2 || data.sections.length > MAX_SECTIONS * 2 || data.measures.length > MAX_MEASURES * 2) return { ok: false, error: 'quest.jsonTooBig' };
  const categories = data.categories.filter(isRecord).map((item): MeasureCategory => { const label = localized(item.label); return { id: str(item.id, 40), ...(label ? { label } : {}) }; });
  const sections = data.sections.filter(isRecord).map((item): MeasureSection => { const title = localized(item.title); const hint = localized(item.hint); return { id: str(item.id, 40), ...(title ? { title } : {}), ...(hint ? { hint } : {}) }; });
  const measures = data.measures.filter(isRecord).map((item): MeasureDef => {
    const id = str(item.id, 40); const labels = localized(item.labels);
    const kind = item.kind === 'computed' ? 'computed' : 'input';
    const unit = item.unit === 'hours' || item.unit === 'currency' ? item.unit : 'count';
    const formula = isRecord(item.formula) ? { add: Array.isArray(item.formula.add) ? item.formula.add.map((ref) => str(ref, 40)).filter(Boolean).slice(0, 40) : [], ...(Array.isArray(item.formula.subtract) && item.formula.subtract.length ? { subtract: item.formula.subtract.map((ref) => str(ref, 40)).filter(Boolean).slice(0, 40) } : {}) } : undefined;
    const max = typeof item.max === 'number' && Number.isFinite(item.max) && item.max > 0 ? item.max : undefined;
    return { id, section: str(item.section, 40), kind, unit, labelKey: `measures.${id}`, perCategory: item.perCategory !== false, ...(labels ? { labels } : {}), ...(max !== undefined ? { max } : {}), ...(kind === 'computed' && formula ? { formula } : {}) };
  });
  // A file written before documents existed keeps the default kinds instead of silently dropping them.
  const documents: DocumentRequirement[] = Array.isArray(data.documents)
    ? data.documents.filter(isRecord).slice(0, MAX_DOCUMENTS * 2).map((item): DocumentRequirement => { const label = localized(item.label); return { id: str(item.id, 40), required: item.required === true, ...(label ? { label } : {}) }; })
    : defaultDocuments();
  const version = /^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(str(data.version, 12)) ? str(data.version, 12) : suggestTemplateVersion();
  return { ok: true, draft: { version: compareVersions(version, latestPublishedVersion()) > 0 && !stored().some((item) => item.version === version) ? version : suggestTemplateVersion(), name: str(data.name, 80) || 'Imported template', notes: '', categories, sections, measures, documents } };
}

/** The default document kinds with their wording filled in, for a draft that has none of its own. */
export const defaultDocuments = (): DocumentRequirement[] => materialize(BUILT_IN_CATALOGUE).documents ?? [];
