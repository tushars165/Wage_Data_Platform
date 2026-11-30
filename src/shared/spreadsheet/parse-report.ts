import type { Cell, CellValue } from 'exceljs';
import { inputMeasures, scopesFor, type MeasureCatalogue, type MeasureDef, type MeasureValues } from '../measures';
import { ID_ROW_MARKER, TEMPLATE_FORMAT, type ReportSheetContext } from './report-workbook';

export const MAX_IMPORT_FILE_BYTES = 2_000_000;
const MAX_ISSUES = 60;
const HEADER_SEARCH_ROWS = 15;

/** `key` is an i18n key under `excel.` in the supplier namespace; `params` fill its placeholders. */
export interface ImportIssue { level: 'error' | 'warning'; key: string; params?: Record<string, string | number>; /** Set when the issue is about one question, so the screen can show its translated label. */ measureId?: string; scopeId?: string; }

export interface ImportResult {
  /** True when no errors were found and the values can be applied. */
  ok: boolean;
  values?: MeasureValues;
  /** How many cells held a usable number. */
  filled: number;
  issues: ImportIssue[];
}

type Expected = Pick<ReportSheetContext, 'assignmentId' | 'currency'>;

/** The text of a cell, or a number, whatever form Excel stored it in (plain value, formula result, rich text). */
function plain(value: CellValue): string | number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number' || typeof value === 'string') return value;
  if (typeof value === 'boolean' || value instanceof Date) return String(value);
  if ('result' in value) return plain(value.result as CellValue);
  if ('richText' in value) return value.richText.map((part) => part.text).join('');
  if ('text' in value) return String(value.text);
  return null;
}

/** Excel stores numbers as numbers, but people also type "1,234.50" or "1 234,5" as text. Anything else is not a number. */
function toNumber(raw: string | number): number | null {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  const text = raw.trim().replace(/\s/g, '');
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(text)) return Number(text.replace(/,/g, ''));
  if (/^\d+([.,]\d+)?$/.test(text)) return Number(text.replace(',', '.'));
  return null;
}

function infoValues(sheet: { eachRow: (callback: (row: { getCell: (index: number) => Cell }) => void) => void }): Record<string, string> {
  const found: Record<string, string> = {};
  sheet.eachRow((row) => { const key = plain(row.getCell(1).value); const value = plain(row.getCell(2).value); if (typeof key === 'string' && value !== null) found[key] = String(value); });
  return found;
}

const wrong = (key: string, params?: ImportIssue['params']): ImportResult => ({ ok: false, filled: 0, issues: [{ level: 'error', key, ...(params ? { params } : {}) }] });

/**
 * Read a filled-in template. Nothing is applied here: the caller shows the result and applies `values` only when `ok`.
 * Values are found by question id and category id, never by cell position, so inserted rows or moved columns do not matter.
 */
export async function parseReportWorkbook(data: ArrayBuffer, expected: Expected, catalogue: MeasureCatalogue): Promise<ImportResult> {
  const { default: ExcelJS } = await import('exceljs');
  const workbook = new ExcelJS.Workbook();
  try { await workbook.xlsx.load(data); } catch { return wrong('errUnreadable'); }

  const infoSheet = workbook.worksheets.find((sheet) => Object.keys(infoValues(sheet)).includes('format'));
  const info = infoSheet ? infoValues(infoSheet) : {};
  if (!infoSheet || info.format !== TEMPLATE_FORMAT) return wrong('errNotTemplate');
  if (info.catalogueId !== catalogue.id || info.catalogueVersion !== catalogue.version) return wrong('errCatalogue', { found: `${info.catalogueId} ${info.catalogueVersion}`, expected: `${catalogue.id} ${catalogue.version}` });
  if (info.assignmentId !== expected.assignmentId) return wrong('errWrongFacility', { facility: info.facility ?? '?', cycle: info.cycle ?? '?' });
  if ((info.currency ?? '').toUpperCase() !== expected.currency.toUpperCase()) return wrong('errCurrency', { found: info.currency ?? '?', expected: expected.currency });

  // Find the hidden technical row by its marker, wherever it is.
  let reportSheet: (typeof workbook.worksheets)[number] | undefined;
  let headerRow = 0;
  for (const sheet of workbook.worksheets) {
    for (let index = 1; index <= Math.min(HEADER_SEARCH_ROWS, sheet.rowCount); index += 1) if (plain(sheet.getRow(index).getCell(1).value) === ID_ROW_MARKER) { reportSheet = sheet; headerRow = index; break; }
    if (reportSheet) break;
  }
  if (!reportSheet) return wrong('errNotTemplate');
  const scopeColumns = new Map<string, number>();
  reportSheet.getRow(headerRow).eachCell((cell, column) => { const id = plain(cell.value); if (typeof id === 'string' && catalogue.categories.some((category) => category.id === id)) scopeColumns.set(id, column); });
  if (scopeColumns.size === 0) return wrong('errNoColumns');

  const defs = new Map(inputMeasures(catalogue).map((def) => [def.id, def]));
  const knownIds = new Set(catalogue.measures.map((def) => def.id));
  const values: MeasureValues = Object.fromEntries([...defs.values()].map((def) => [def.id, Object.fromEntries(scopesFor(def, catalogue).map((scope) => [scope, 0]))]));
  const issues: ImportIssue[] = [];
  const seen = new Set<string>();
  let filled = 0; let blank = 0; let ignored = 0;
  const add = (issue: ImportIssue) => { if (issues.length < MAX_ISSUES) issues.push(issue); };

  for (let index = headerRow + 1; index <= reportSheet.rowCount; index += 1) {
    const row = reportSheet.getRow(index);
    const idCell = plain(row.getCell(1).value);
    if (typeof idCell !== 'string' || idCell.trim() === '') continue;
    const id = idCell.trim();
    const def: MeasureDef | undefined = defs.get(id);
    if (!def) { if (!knownIds.has(id)) ignored += 1; continue; } // calculated rows are recomputed by the app, so they are skipped on purpose
    if (seen.has(id)) { add({ level: 'error', key: 'errDuplicate', measureId: id }); continue; }
    seen.add(id);
    for (const scope of scopesFor(def, catalogue)) {
      const column = scopeColumns.get(scope) ?? scopeColumns.values().next().value as number;
      const cell = row.getCell(column);
      const raw = plain(cell.value);
      const where = { measureId: id, scopeId: scope };
      if (raw === null || (typeof raw === 'string' && raw.trim() === '')) { blank += 1; continue; }
      const number = toNumber(raw);
      const address = cell.address;
      if (number === null) { add({ level: 'error', key: 'errNotNumber', params: { cell: address, value: String(raw).slice(0, 30) }, ...where }); continue; }
      if (number < 0) { add({ level: 'error', key: 'errNegative', params: { cell: address }, ...where }); continue; }
      if (def.unit === 'count' && !Number.isInteger(number)) { add({ level: 'error', key: 'errWholeNumber', params: { cell: address }, ...where }); continue; }
      const max = def.max ?? 50_000_000;
      if (number > max) { add({ level: 'error', key: 'errTooBig', params: { cell: address, max }, ...where }); continue; }
      values[id]![scope] = number;
      filled += 1;
    }
  }
  const missing = [...defs.keys()].filter((id) => !seen.has(id)).length;
  if (missing > 0) add({ level: 'warning', key: 'warnMissingRows', params: { count: missing } });
  if (blank > 0) add({ level: 'warning', key: 'warnBlank', params: { count: blank } });
  if (ignored > 0) add({ level: 'warning', key: 'warnIgnored', params: { count: ignored } });
  if (filled === 0 && !issues.some((issue) => issue.level === 'error')) add({ level: 'error', key: 'errNoValues' });
  const ok = !issues.some((issue) => issue.level === 'error');
  return { ok, ...(ok ? { values } : {}), filled, issues };
}
