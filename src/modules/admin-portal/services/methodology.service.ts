import { ILLUSTRATIVE_METHODOLOGY_ID, BUILT_IN_METHODOLOGIES, compareVersions, getCurrentMethodology, isVersion, nextMinor, paramsOfRecord, type MethodologyParams, type WageBasis } from '../../../shared/methodology';
import { getRecords, saveRecords } from '../../../shared/services/records';
import type { MethodologyVersionRecord, User } from '../../../shared/types';
import { logAdminActivity, nextId } from './admin-data.service';

/** One line in the version list: a built-in version (from code) or one created in the app. */
export interface VersionRow {
  key: string;
  /** Present for versions created in the app. */
  record?: MethodologyVersionRecord;
  methodologyId: string;
  version: string;
  status: 'draft' | 'published';
  builtIn: boolean;
  params: MethodologyParams;
  /** The admin's note. Built-in versions use a translated description instead. */
  notes: string;
  descriptionKey?: string;
  createdBy?: string;
  createdAt?: string;
  publishedBy?: string;
  publishedAt?: string;
  /** How many saved assessments were made with this version. */
  usedBy: number;
  isCurrent: boolean;
}

/** Form values arrive as text so the form can show what the user typed. */
export interface VersionInput { version: string; nearBandPercent: string; inKindCapPercent: string; wageBasis: WageBasis; excludeOvertime: boolean; notes: string; }
export type VersionErrors = Partial<Record<keyof VersionInput, string>>;
export type Outcome<T = object> = ({ ok: true } & T) | { ok: false; error: string };

export const MAX_NEAR_BAND = 50;
export const MAX_IN_KIND_CAP = 100;
export const MAX_NOTES = 240;

const toNumber = (value: string): number => (value.trim() === '' ? NaN : Number(value.replace(',', '.')));
const stored = (): MethodologyVersionRecord[] => getRecords('methodologyVersions');

export function getVersionRows(): VersionRow[] {
  const assessments = getRecords('wageAssessments');
  const used = (id: string, version: string) => assessments.filter((item) => (item.methodologyId ?? ILLUSTRATIVE_METHODOLOGY_ID) === id && (item.methodologyVersion ?? '1.0.0') === version).length;
  const current = getCurrentMethodology();
  const builtIn: VersionRow[] = BUILT_IN_METHODOLOGIES.map((item) => ({ key: `built-in:${item.id}@${item.version}`, methodologyId: item.id, version: item.version, status: 'published', builtIn: true, params: item.params, notes: '', descriptionKey: item.descriptionKey,
    usedBy: used(item.id, item.version), isCurrent: item.id === current.id && item.version === current.version }));
  const created: VersionRow[] = stored().map((record) => ({ key: record.id, record, methodologyId: record.methodologyId, version: record.version, status: record.status, builtIn: false,
    params: paramsOfRecord(record), notes: record.notes, createdBy: record.createdBy, createdAt: record.createdAt,
    ...(record.publishedBy ? { publishedBy: record.publishedBy } : {}), ...(record.publishedAt ? { publishedAt: record.publishedAt } : {}),
    usedBy: record.status === 'published' ? used(record.methodologyId, record.version) : 0, isCurrent: record.status === 'published' && record.methodologyId === current.id && record.version === current.version }));
  // Newest created version first; the built-in versions (no creation date) after them, highest version first.
  return [...created.sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? '') || compareVersions(b.version, a.version)), ...builtIn.sort((a, b) => compareVersions(b.version, a.version))];
}

const publishedVersions = (): string[] => getVersionRows().filter((row) => row.status === 'published').map((row) => row.version);
const latestPublished = (): string => publishedVersions().sort(compareVersions).pop() ?? '1.0.0';

/** A sensible default for the next version: one minor step above the newest version of any status. */
export function suggestNextVersion(): string {
  const all = getVersionRows().map((row) => row.version).sort(compareVersions);
  return nextMinor(all[all.length - 1] ?? '1.0.0');
}

/** Field errors are i18n keys in the admin namespace. `ignoreId` is the draft being edited. */
export function validateVersionInput(input: VersionInput, ignoreId?: string): VersionErrors {
  const errors: VersionErrors = {};
  const version = input.version.trim();
  if (!version) errors.version = 'required';
  else if (!isVersion(version)) errors.version = 'meth.errVersionFormat';
  else if (getVersionRows().some((row) => row.version === version && (!ignoreId || row.record?.id !== ignoreId))) errors.version = 'meth.errVersionExists';
  else if (compareVersions(version, latestPublished()) <= 0) errors.version = 'meth.errNotNewer';
  const band = toNumber(input.nearBandPercent);
  if (!Number.isFinite(band)) errors.nearBandPercent = 'required';
  else if (band < 0 || band > MAX_NEAR_BAND) errors.nearBandPercent = 'meth.errBand';
  const cap = toNumber(input.inKindCapPercent);
  if (!Number.isFinite(cap)) errors.inKindCapPercent = 'required';
  else if (cap < 0 || cap > MAX_IN_KIND_CAP) errors.inKindCapPercent = 'meth.errCap';
  const notes = input.notes.trim();
  if (!notes) errors.notes = 'required';
  else if (notes.length > MAX_NOTES) errors.notes = 'meth.errNotes';
  return errors;
}

export const paramsFromInput = (input: VersionInput): MethodologyParams => ({ nearBandPercent: toNumber(input.nearBandPercent), inKindCapPercentOfBenchmark: toNumber(input.inKindCapPercent), wageBasis: input.wageBasis, excludeOvertime: input.excludeOvertime });

/** Create a draft, or update an existing draft. Published versions cannot be changed. */
export function saveDraft(actor: User, input: VersionInput, options: { id?: string; basedOnVersion?: string } = {}): Outcome<{ record: MethodologyVersionRecord }> {
  const rows = stored();
  const previous = options.id ? rows.find((item) => item.id === options.id) : undefined;
  if (options.id && (!previous || previous.status !== 'draft')) return { ok: false, error: 'meth.errNotDraft' };
  if (Object.keys(validateVersionInput(input, options.id)).length > 0) return { ok: false, error: 'meth.errInvalid' };
  const now = new Date().toISOString();
  const record: MethodologyVersionRecord = { id: previous?.id ?? nextId('meth', rows.map((item) => item.id)), methodologyId: previous?.methodologyId ?? ILLUSTRATIVE_METHODOLOGY_ID, version: input.version.trim(), status: 'draft',
    nearBandPercent: toNumber(input.nearBandPercent), inKindCapPercent: toNumber(input.inKindCapPercent), wageBasis: input.wageBasis, excludeOvertime: input.excludeOvertime, notes: input.notes.trim(),
    ...((previous?.basedOnVersion ?? options.basedOnVersion) ? { basedOnVersion: previous?.basedOnVersion ?? options.basedOnVersion } : {}), createdBy: previous?.createdBy ?? actor.id, createdAt: previous?.createdAt ?? now, updatedAt: now };
  const next = previous ? rows.map((item) => (item.id === record.id ? record : item)) : [...rows, record];
  if (!saveRecords('methodologyVersions', next)) return { ok: false, error: 'browserStorageError' };
  logAdminActivity(actor, previous ? 'methodology-updated' : 'methodology-created', 'methodology', record.id, `${previous ? 'Updated' : 'Created'} draft methodology ${record.methodologyId} ${record.version}`);
  return { ok: true, record };
}

export function deleteDraft(actor: User, id: string): Outcome {
  const rows = stored();
  const target = rows.find((item) => item.id === id);
  if (!target || target.status !== 'draft') return { ok: false, error: 'meth.errNotDraft' };
  if (!saveRecords('methodologyVersions', rows.filter((item) => item.id !== id))) return { ok: false, error: 'browserStorageError' };
  logAdminActivity(actor, 'methodology-deleted', 'methodology', id, `Deleted draft methodology ${target.methodologyId} ${target.version}`);
  return { ok: true };
}

/**
 * Publish a draft. From then on it cannot be edited or deleted, and it becomes the version used for new submissions.
 * Results already saved keep the version they were made with.
 */
export function publishVersion(actor: User, id: string): Outcome {
  const rows = stored();
  const target = rows.find((item) => item.id === id);
  if (!target || target.status !== 'draft') return { ok: false, error: 'meth.errNotDraft' };
  // Re-check at publish time: another version may have been published since this draft was written.
  if (compareVersions(target.version, latestPublished()) <= 0) return { ok: false, error: 'meth.errNotNewer' };
  const now = new Date().toISOString();
  const published: MethodologyVersionRecord = { ...target, status: 'published', updatedAt: now, publishedBy: actor.id, publishedAt: now };
  if (!saveRecords('methodologyVersions', rows.map((item) => (item.id === id ? published : item)))) return { ok: false, error: 'browserStorageError' };
  logAdminActivity(actor, 'methodology-published', 'methodology', id, `Published methodology ${target.methodologyId} ${target.version}`);
  return { ok: true };
}

export const inputFromRow = (row: VersionRow, version: string): VersionInput => ({ version, nearBandPercent: String(row.params.nearBandPercent), inKindCapPercent: String(row.params.inKindCapPercentOfBenchmark), wageBasis: row.params.wageBasis, excludeOvertime: row.params.excludeOvertime, notes: row.record?.notes ?? '' });
