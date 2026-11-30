import { getRecords, saveRecords } from '../../../shared/services/records';
import type { RegionalBenchmark, User } from '../../../shared/types';
import { canonicalCountry } from '../../../shared/utils/countries';
import { addDays, findBenchmark, findOverlap, isIsoDate, placeKey, placeLabel, type BenchmarkLookup } from '../../../shared/utils/benchmarks';
import { getAdminScope, logAdminActivity, nextId } from './admin-data.service';

export const CSV_COLUMNS = ['country', 'region', 'currency', 'monthly_living_wage', 'effective_from', 'effective_to', 'source', 'notes'] as const;
const REQUIRED_COLUMNS = ['country', 'currency', 'monthly_living_wage', 'effective_from', 'source'] as const;
export const MAX_IMPORT_BYTES = 1_000_000;
export const MAX_IMPORT_ROWS = 500;

export interface BenchmarkInput { country: string; region: string; currency: string; monthlyLivingWage: number; effectiveFrom: string; effectiveTo: string | null; source: string; notes: string; }
export interface Message { key: string; params?: Record<string, string | number>; }

export const getBenchmarks = (): RegionalBenchmark[] => getRecords('regionalBenchmarks');
export const parseAmount = (value: string): number => Number(value.replace(/[,\s]/g, ''));

/** Save one benchmark from the form. Rejects overlapping dates for the same place. */
export function saveBenchmark(actor: User, input: BenchmarkInput, id?: string): { ok: true; record: RegionalBenchmark } | { ok: false; error: Message } {
  const rows = getBenchmarks();
  const clash = findOverlap(rows, input, id);
  if (clash) return { ok: false, error: { key: 'bench.errOverlap', params: { place: placeLabel(clash), from: clash.effectiveFrom, to: clash.effectiveTo ?? '' } } };
  const previous = id ? rows.find((item) => item.id === id) : undefined;
  const record: RegionalBenchmark = { ...previous, id: id ?? nextId('bench', rows.map((item) => item.id)), country: input.country, region: input.region, currency: input.currency.toUpperCase(), monthlyLivingWage: input.monthlyLivingWage,
    effectiveFrom: input.effectiveFrom, effectiveTo: input.effectiveTo, source: input.source, ...(input.notes ? { notes: input.notes } : {}), origin: previous?.origin ?? 'manual', illustrative: previous?.illustrative ?? false };
  if (!input.notes) delete record.notes;
  const next = id ? rows.map((item) => (item.id === id ? record : item)) : [...rows, record];
  if (!saveRecords('regionalBenchmarks', next)) return { ok: false, error: { key: 'browserStorageError' } };
  logAdminActivity(actor, id ? 'benchmark-updated' : 'benchmark-created', 'benchmark', record.id, `${id ? 'Updated' : 'Added'} benchmark ${placeLabel(record)} from ${record.effectiveFrom}`);
  return { ok: true, record };
}

export function deleteBenchmark(actor: User, id: string): boolean {
  const rows = getBenchmarks();
  const target = rows.find((item) => item.id === id);
  if (!target || !saveRecords('regionalBenchmarks', rows.filter((item) => item.id !== id))) return false;
  logAdminActivity(actor, 'benchmark-deleted', 'benchmark', id, `Deleted benchmark ${placeLabel(target)} from ${target.effectiveFrom}`);
  return true;
}

// ---------- CSV ----------
export const templateCsv = (): string => [CSV_COLUMNS.join(','),
  'Portugal,Porto,EUR,1510,2027-01-01,,Research partner 2027 edition,Example row. Delete it before uploading.',
  'Portugal,,EUR,1380,2025-01-01,,Research partner 2025 edition,Empty region means a country-wide figure.'].join('\n') + '\n';

/** Minimal RFC 4180 parser: quoted fields, doubled quotes, CRLF or LF, and a leading BOM. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = []; let field = ''; let quoted = false;
  const source = text.replace(/^﻿/, '');
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (quoted) {
      if (char === '"') { if (source[i + 1] === '"') { field += '"'; i += 1; } else quoted = false; } else field += char;
    } else if (char === '"') quoted = true;
    else if (char === ',') { row.push(field); field = ''; }
    else if (char === '\n' || char === '\r') { if (char === '\r' && source[i + 1] === '\n') i += 1; row.push(field); rows.push(row); row = []; field = ''; }
    else field += char;
  }
  if (field !== '' || row.length > 0) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((cell) => cell.trim() !== ''));
}

export interface PlannedRow { line: number; values: Partial<BenchmarkInput>; errors: Message[]; closes: { id: string; label: string; newEnd: string }[]; }
export interface ImportPlan { headerError?: Message; rows: PlannedRow[]; validCount: number; errorCount: number; closeCount: number; }

/** Validate every CSV row without writing anything. Rows are checked in order against the stored records and the rows accepted before them. */
export function planBenchmarkImport(text: string, existing: RegionalBenchmark[], options: { autoClose: boolean }): ImportPlan {
  const empty: ImportPlan = { rows: [], validCount: 0, errorCount: 0, closeCount: 0 };
  const table = parseCsv(text);
  if (table.length === 0) return { ...empty, headerError: { key: 'bench.errEmptyFile' } };
  const header = table[0].map((cell) => cell.trim().toLowerCase());
  const missing = REQUIRED_COLUMNS.filter((column) => !header.includes(column));
  if (missing.length > 0) return { ...empty, headerError: { key: 'bench.errMissingColumns', params: { columns: missing.join(', ') } } };
  if (table.length - 1 > MAX_IMPORT_ROWS) return { ...empty, headerError: { key: 'bench.errTooManyRows', params: { max: MAX_IMPORT_ROWS } } };
  const col = (row: string[], name: string) => (row[header.indexOf(name)] ?? '').trim();
  let working = existing.map((item) => ({ ...item }));
  const rows: PlannedRow[] = [];
  table.slice(1).forEach((cells, index) => {
    const errors: Message[] = [];
    const rawCountry = col(cells, 'country'); const country = canonicalCountry(rawCountry) ?? rawCountry; const region = col(cells, 'region'); const currency = col(cells, 'currency').toUpperCase();
    const amount = parseAmount(col(cells, 'monthly_living_wage')); const effectiveFrom = col(cells, 'effective_from'); const to = col(cells, 'effective_to'); const source = col(cells, 'source'); const notes = col(cells, 'notes');
    if (!rawCountry) errors.push({ key: 'bench.rowCountry' });
    else if (!canonicalCountry(rawCountry)) errors.push({ key: 'bench.rowCountryUnknown', params: { country: rawCountry } });
    if (!/^[A-Z]{3}$/.test(currency)) errors.push({ key: 'bench.errCurrency' });
    if (!Number.isFinite(amount) || amount <= 0) errors.push({ key: 'bench.errAmount' });
    if (!isIsoDate(effectiveFrom)) errors.push({ key: 'bench.rowFrom' });
    if (to && !isIsoDate(to)) errors.push({ key: 'bench.rowTo' });
    if (isIsoDate(effectiveFrom) && to && isIsoDate(to) && to < effectiveFrom) errors.push({ key: 'bench.errEndBeforeStart' });
    if (!source) errors.push({ key: 'bench.rowSource' });
    const values: Partial<BenchmarkInput> = { country, region, currency, monthlyLivingWage: amount, effectiveFrom, effectiveTo: to || null, source, notes };
    const closes: PlannedRow['closes'] = [];
    if (errors.length === 0) {
      const candidate = { country, region, effectiveFrom, effectiveTo: to || null };
      for (let guard = 0; guard < 10; guard += 1) {
        const clash = findOverlap(working, candidate);
        if (!clash) break;
        const fileOrder = clash.id.startsWith('import-');
        // A new edition may close an earlier record that is still open or runs past the new start,
        // as long as the new record covers the rest of that period. Anything else is a genuine conflict.
        const replacesTail = candidate.effectiveTo === null || (clash.effectiveTo !== null && candidate.effectiveTo >= clash.effectiveTo);
        if (options.autoClose && !fileOrder && clash.effectiveFrom < effectiveFrom && replacesTail) {
          const newEnd = addDays(effectiveFrom, -1);
          closes.push({ id: clash.id, label: placeLabel(clash), newEnd });
          working = working.map((item) => (item.id === clash.id ? { ...item, effectiveTo: newEnd } : item));
        } else { errors.push({ key: 'bench.errOverlap', params: { place: placeLabel(clash), from: clash.effectiveFrom, to: clash.effectiveTo ?? '' } }); break; }
      }
    }
    if (errors.length === 0) working.push({ id: `import-${index}`, country, region, currency, monthlyLivingWage: amount, effectiveFrom, effectiveTo: to || null, source, illustrative: false });
    rows.push({ line: index + 2, values, errors, closes: errors.length === 0 ? closes : [] });
  });
  const valid = rows.filter((row) => row.errors.length === 0);
  return { rows, validCount: valid.length, errorCount: rows.length - valid.length, closeCount: valid.reduce((sum, row) => sum + row.closes.length, 0) };
}

/** Write the valid rows of a plan in one save. Closed records keep their history; new ones are marked as uploaded. */
export function applyBenchmarkImport(actor: User, plan: ImportPlan, fileName: string): { ok: boolean; added: number; closed: number } {
  const stored = getBenchmarks();
  const closing = new Map<string, string>();
  const additions: RegionalBenchmark[] = [];
  const ids = stored.map((item) => item.id);
  for (const row of plan.rows) {
    if (row.errors.length > 0) continue;
    for (const close of row.closes) closing.set(close.id, close.newEnd);
    const v = row.values as BenchmarkInput;
    const id = nextId('bench', ids); ids.push(id);
    additions.push({ id, country: v.country, region: v.region, currency: v.currency, monthlyLivingWage: v.monthlyLivingWage, effectiveFrom: v.effectiveFrom, effectiveTo: v.effectiveTo, source: v.source, ...(v.notes ? { notes: v.notes } : {}), origin: 'upload', illustrative: false });
  }
  const next = [...stored.map((item) => (closing.has(item.id) ? { ...item, effectiveTo: closing.get(item.id) ?? item.effectiveTo } : item)), ...additions];
  if (additions.length === 0 || !saveRecords('regionalBenchmarks', next)) return { ok: false, added: 0, closed: 0 };
  logAdminActivity(actor, 'benchmarks-imported', 'benchmark', additions[0].id, `Imported ${additions.length} benchmarks from ${fileName}${closing.size ? `, closed ${closing.size} earlier records` : ''}`);
  return { ok: true, added: additions.length, closed: closing.size };
}

// ---------- Coverage ----------
export interface CoverageRow { facilityId: string; facilityName: string; place: string; currencyHint?: string; lookup: BenchmarkLookup; }
/** For each facility in the admin's scope: which benchmark an assessment would use for the cycle's start date. */
export function getCoverage(user: User | null, cycleStart: string): CoverageRow[] {
  const benchmarks = getBenchmarks();
  return getAdminScope(user).facilities.filter((facility) => facility.status === 'active').map((facility) => ({
    facilityId: facility.id, facilityName: facility.name, place: placeLabel(facility), lookup: findBenchmark(benchmarks, { country: facility.country, region: facility.region }, cycleStart),
  }));
}
export { placeKey };
