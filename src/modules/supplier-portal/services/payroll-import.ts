import { inputMeasures, scopesFor, type MeasureCatalogue, type MeasureDef, type MeasureValues } from '../../../shared/measures';
import { emptyMeasureValues } from '../types/wage-report-form';

/**
 * Import from a supplier's own payroll export (one row per worker), as opposed to the platform's Excel template.
 * Everything here runs in the browser: the file never leaves the device, only the resulting monthly averages are
 * put into the report.
 */

export type Cell = string | number | null;
export interface Sheet { name: string; rows: Cell[][]; }

/** Payroll files are a few thousand rows; anything much bigger is not a single facility's payroll. */
export const MAX_PAYROLL_FILE_BYTES = 5_000_000;
const MAX_ROWS = 20_000;

/** How often the file's amounts and hours are paid or counted. The report asks for monthly figures. */
export type PayPeriod = 'monthly' | 'semi-monthly' | 'fortnightly' | 'weekly' | 'annual';
export const PAY_PERIODS: PayPeriod[] = ['monthly', 'semi-monthly', 'fortnightly', 'weekly', 'annual'];
const TO_MONTHLY: Record<PayPeriod, number> = { monthly: 1, 'semi-monthly': 2, fortnightly: 26 / 12, weekly: 52 / 12, annual: 1 / 12 };

/** Which file column feeds which question, and how rows become worker categories. Columns are kept by header text, so a saved mapping fits next cycle's file. */
export interface PayrollMapping {
  /** measure id -> header text of the column it is read from. Missing means "not in the file" (0). */
  columns: Record<string, string>;
  /** Header of the column that says which category a worker is in. Null: every row is `defaultCategory`. */
  categoryColumn: string | null;
  defaultCategory: string;
  /** Text found in the category column -> category id, or '' to leave such rows out. */
  categoryValues: Record<string, string>;
  payPeriod: PayPeriod;
}

export interface PayrollResult {
  values: MeasureValues;
  /** Workers counted per category id. */
  workers: Record<string, number>;
  /** How many report cells were given a value. */
  filled: number;
  skippedTotals: number;
  skippedUnmapped: number;
  skippedEmpty: number;
  notNumbers: number;
  negatives: number;
}

// ---------------------------------------------------------------- reading files

/** Text or number of an ExcelJS cell value, whatever form Excel stored it in. */
function plain(value: unknown): Cell {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string') return value.trim() === '' ? null : value.trim();
  if (typeof value === 'boolean') return String(value);
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === 'object') {
    const v = value as { result?: unknown; richText?: Array<{ text: string }>; text?: unknown };
    if ('result' in v) return plain(v.result);
    if (v.richText) return plain(v.richText.map((part) => part.text).join(''));
    if ('text' in v) return plain(v.text);
  }
  return null;
}

/** RFC 4180 CSV, with the separator guessed from the first line (comma, semicolon or tab). */
export function parseCsv(text: string): Cell[][] {
  const clean = text.replace(/^﻿/, '');
  const firstLine = clean.slice(0, clean.indexOf('\n') >= 0 ? clean.indexOf('\n') : undefined);
  const separator = [';', '\t', ','].reduce((best, candidate) => (firstLine.split(candidate).length > firstLine.split(best).length ? candidate : best), ',');
  const rows: Cell[][] = [];
  let row: Cell[] = [];
  let field = '';
  let quoted = false;
  const push = () => { const value = field.trim(); row.push(value === '' ? null : value); field = ''; };
  for (let i = 0; i < clean.length; i += 1) {
    const char = clean[i];
    if (quoted) {
      if (char === '"' && clean[i + 1] === '"') { field += '"'; i += 1; } else if (char === '"') quoted = false; else field += char;
    } else if (char === '"' && field.trim() === '') { quoted = true; field = ''; }
    else if (char === separator) push();
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && clean[i + 1] === '\n') i += 1;
      push(); rows.push(row); row = [];
      if (rows.length > MAX_ROWS) break;
    } else field += char;
  }
  if (field !== '' || row.length > 0) { push(); rows.push(row); }
  return rows.filter((cells) => cells.some((cell) => cell !== null));
}

/** Every sheet of an .xlsx or .csv file, as rows of text and numbers. Throws on a file that cannot be read. */
export async function readPayrollFile(file: File): Promise<Sheet[]> {
  if (/\.csv$/i.test(file.name) || file.type === 'text/csv') return [{ name: file.name, rows: parseCsv(await file.text()) }];
  const { default: ExcelJS } = await import('exceljs');
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(await file.arrayBuffer());
  return workbook.worksheets.map((sheet) => {
    const rows: Cell[][] = [];
    sheet.eachRow({ includeEmpty: false }, (row) => {
      if (rows.length > MAX_ROWS) return;
      const cells: Cell[] = [];
      for (let column = 1; column <= sheet.columnCount; column += 1) cells.push(plain(row.getCell(column).value));
      if (cells.some((cell) => cell !== null)) rows.push(cells);
    });
    return { name: sheet.name, rows };
  }).filter((sheet) => sheet.rows.length > 1);
}

/** The header is the first row (of the first 20) with at least three text cells and mostly text. */
export function detectHeaderRow(rows: Cell[][]): number {
  for (let index = 0; index < Math.min(rows.length, 20); index += 1) {
    const cells = rows[index].filter((cell) => cell !== null);
    const texts = cells.filter((cell) => typeof cell === 'string' && !/^[-+]?[\d.,\s]+$/.test(cell));
    if (texts.length >= 3 && texts.length >= cells.length * 0.6) return index;
  }
  return 0;
}

/** Header texts of a sheet, with empty or repeated headers made unique ("Column 4", "Amount (2)"). */
export function headersOf(rows: Cell[][], headerRow: number): string[] {
  const seen = new Map<string, number>();
  const width = Math.max(...rows.slice(headerRow, headerRow + 50).map((row) => row.length), 0);
  return Array.from({ length: width }, (_, index) => {
    const base = String(rows[headerRow]?.[index] ?? '').replace(/\s+/g, ' ').trim() || `Column ${index + 1}`;
    const count = (seen.get(base) ?? 0) + 1;
    seen.set(base, count);
    return count === 1 ? base : `${base} (${count})`;
  });
}

// ---------------------------------------------------------------- suggestions

/** Words that usually name each built-in question's column, in English and Chinese. Earlier entries are stronger. */
const HINTS: Record<string, string[]> = {
  regularHours: ['regular hours', 'normal hours', 'ordinary hours', 'standard hours', 'hours worked', 'working hours', 'work hours', '正常工时', '标准工时', '出勤工时', '工时'],
  overtimeHours: ['overtime hours', 'ot hours', 'ot hrs', 'extra hours', '加班工时', '加班时数', '加班小时'],
  baseWage: ['basic salary', 'base salary', 'basic pay', 'base pay', 'basic wage', 'base wage', 'basic', 'salary', 'wage', '基本工资', '底薪', '基本薪资'],
  overtimePay: ['overtime pay', 'overtime amount', 'ot pay', 'ot amount', 'overtime', '加班费', '加班工资'],
  housingAllowance: ['housing allowance', 'rent allowance', 'hra', 'housing', '住房补贴', '房补', '住房津贴'],
  transportAllowance: ['transport allowance', 'travel allowance', 'conveyance', 'transport', '交通补贴', '车补', '交通津贴'],
  otherAllowance: ['other allowance', 'allowances', 'allowance', '其他补贴', '津贴', '补贴'],
  bonuses: ['bonus', 'incentive', 'attendance bonus', 'commission', '奖金', '绩效', '全勤奖'],
  foodBenefit: ['meal', 'food', 'canteen', 'lunch', '伙食', '餐补', '餐费', '膳食'],
  accommodationBenefit: ['accommodation', 'dormitory', 'dorm', 'lodging', 'hostel', '宿舍', '住宿'],
  otherBenefit: ['other benefit', 'in-kind', 'in kind', 'benefit in kind', '其他福利', '实物'],
  incomeTax: ['income tax', 'paye', 'tax', 'withholding', '个人所得税', '个税', '所得税'],
  socialSecurity: ['social security', 'social insurance', 'pension', 'provident fund', 'national insurance', 'epf', 'esi', '社保', '社会保险', '养老', '公积金'],
  otherDeductions: ['other deduction', 'deductions', 'deduction', 'advance', 'loan', '其他扣款', '扣款', '扣除'],
};
const CATEGORY_COLUMN_HINTS = ['employment type', 'contract type', 'worker type', 'employee type', 'worker category', 'category', 'contract', 'type', 'status', '用工类型', '合同类型', '员工类别', '类别', '类型'];
const CATEGORY_VALUE_HINTS: Record<string, string[]> = {
  permanent: ['permanent', 'regular', 'full-time', 'full time', 'fulltime', 'indefinite', 'staff', '正式', '长期', '固定'],
  temporary: ['temporary', 'temp', 'seasonal', 'casual', 'fixed-term', 'fixed term', 'probation', 'trainee', '临时', '季节', '短期', '试用'],
  contractor: ['contractor', 'agency', 'outsourced', 'subcontract', 'third party', 'dispatch', '外包', '劳务', '派遣', '承包'],
};
/** Columns that are never a question, even if a hint word appears in them (e.g. "Wage band", "Employee ID"). */
const NOT_A_VALUE = /\b(id|no\.?|number|code|name|date|band|grade|rate|%|percent)\b|编号|姓名|日期|工号/i;

const normalise = (text: string) => text.toLowerCase().replace(/[_.\-/]+/g, ' ').replace(/\s+/g, ' ').trim();
function score(header: string, hints: string[]): number {
  const h = normalise(header);
  let best = 0;
  hints.forEach((hint, index) => {
    const n = normalise(hint);
    // A hint's rank in its own list matters most; a longer match only breaks ties.
    const weight = (10 - Math.min(index, 9)) * 10;
    if (h === n) best = Math.max(best, 1000 + weight);
    else if (new RegExp(`(^|\\s)${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|\\s)`).test(h) || (/[一-鿿]/.test(n) && h.includes(n))) best = Math.max(best, 100 + weight + n.length);
  });
  return best;
}

/** The category a file value most likely means, or '' when it is unclear. */
export function suggestCategory(value: string, categoryIds: string[]): string {
  let best = ''; let bestScore = 0;
  for (const id of categoryIds) {
    const s = Math.max(score(value, CATEGORY_VALUE_HINTS[id] ?? []), score(value, [id]));
    if (s > bestScore) { best = id; bestScore = s; }
  }
  return best;
}

/** A first mapping from the headers: each question gets its best-matching column, each column is used once. */
export function suggestMapping(headers: string[], rows: Cell[][], headerRow: number, catalogue: MeasureCatalogue): PayrollMapping {
  const categoryIds = catalogue.categories.map((category) => category.id);
  const candidates: Array<{ measure: string; header: string; score: number }> = [];
  for (const def of inputMeasures(catalogue)) {
    const hints = HINTS[def.id] ?? [def.id.replace(/([A-Z])/g, ' $1')];
    for (const header of headers) {
      if (NOT_A_VALUE.test(header)) continue;
      const s = score(header, hints);
      if (s > 0) candidates.push({ measure: def.id, header, score: s });
    }
  }
  const columns: Record<string, string> = {};
  const used = new Set<string>();
  for (const candidate of candidates.sort((a, b) => b.score - a.score)) {
    if (columns[candidate.measure] || used.has(candidate.header)) continue;
    columns[candidate.measure] = candidate.header;
    used.add(candidate.header);
  }
  const categoryColumn = headers
    .filter((header) => !used.has(header))
    .map((header) => ({ header, score: score(header, CATEGORY_COLUMN_HINTS) }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)[0]?.header ?? null;
  const mapping: PayrollMapping = { columns, categoryColumn, defaultCategory: categoryIds[0] ?? '', categoryValues: {}, payPeriod: 'monthly' };
  return { ...mapping, categoryValues: suggestCategoryValues(mapping, headers, rows, headerRow, categoryIds) };
}

/** Distinct texts in the category column (up to 30), each with its suggested category. */
export function suggestCategoryValues(mapping: PayrollMapping, headers: string[], rows: Cell[][], headerRow: number, categoryIds: string[]): Record<string, string> {
  if (!mapping.categoryColumn) return {};
  const index = headers.indexOf(mapping.categoryColumn);
  const values: Record<string, string> = {};
  for (const row of rows.slice(headerRow + 1)) {
    const text = row[index];
    if (text === null || text === undefined) continue;
    const key = String(text).trim();
    if (!(key in values) && Object.keys(values).length < 30) values[key] = mapping.categoryValues[key] ?? suggestCategory(key, categoryIds);
  }
  return values;
}

// ---------------------------------------------------------------- calculating

/** Amounts as payroll systems write them: "€1,234.50", "1.234,50", "(120.00)", "-120", "1 234". Null when it is not a number. */
export function toAmount(cell: Cell): number | null {
  if (cell === null) return null;
  if (typeof cell === 'number') return cell;
  let text = cell.trim();
  const negative = /^\(.*\)$/.test(text) || /^-|-$/.test(text);
  text = text.replace(/[()\s '’]/g, '').replace(/^-|-$/g, '').replace(/^[^\d.,]+|[^\d.,]+$/g, '');
  if (!/^[\d.,]+$/.test(text) || !/\d/.test(text)) return null;
  const lastComma = text.lastIndexOf(','); const lastDot = text.lastIndexOf('.');
  if (lastComma > lastDot) {
    // "1.234,50" or "1234,5": comma is the decimal mark, unless it groups thousands ("1,234")
    text = /^\d{1,3}(,\d{3})+$/.test(text) ? text.replace(/,/g, '') : text.replace(/\./g, '').replace(',', '.');
  } else text = text.replace(/,/g, '');
  const value = Number(text);
  return Number.isFinite(value) ? (negative ? -value : value) : null;
}

const TOTAL_ROW = /^\s*(grand\s*)?(sub\s*)?totals?\b|^\s*sum\b|合计|总计|小计/i;
const round = (value: number, unit: MeasureDef['unit']) => (unit === 'count' ? Math.round(value) : Math.round(value * 100) / 100);

/**
 * One row per worker -> the report's figures. Per category: headcount is the number of workers (or the sum of a
 * mapped count column); hours and money are the average per worker, converted to monthly. A worker with an empty
 * cell counts as 0 for that question, so averages are over all workers of the category.
 */
export function calculatePayroll(rows: Cell[][], headerRow: number, headers: string[], mapping: PayrollMapping, catalogue: MeasureCatalogue): PayrollResult {
  const values = emptyMeasureValues(catalogue);
  const categoryIds = catalogue.categories.map((category) => category.id);
  const columnOf = (header: string | null | undefined) => (header ? headers.indexOf(header) : -1);
  const mapped = inputMeasures(catalogue).map((def) => ({ def, column: columnOf(mapping.columns[def.id]) }));
  const categoryColumn = columnOf(mapping.categoryColumn);
  const factor = TO_MONTHLY[mapping.payPeriod];
  const sums: Record<string, Record<string, number>> = {};
  const workers: Record<string, number> = Object.fromEntries(categoryIds.map((id) => [id, 0]));
  const result: PayrollResult = { values, workers, filled: 0, skippedTotals: 0, skippedUnmapped: 0, skippedEmpty: 0, notNumbers: 0, negatives: 0 };

  for (const row of rows.slice(headerRow + 1)) {
    if (row.some((cell) => typeof cell === 'string' && TOTAL_ROW.test(cell))) { result.skippedTotals += 1; continue; }
    const numbers = mapped.filter((item) => item.column >= 0).map((item) => toAmount(row[item.column] ?? null));
    if (numbers.length > 0 && numbers.every((value) => value === null)) { result.skippedEmpty += 1; continue; }
    let category = mapping.defaultCategory;
    if (categoryColumn >= 0) {
      const text = row[categoryColumn];
      category = text === null || text === undefined ? '' : mapping.categoryValues[String(text).trim()] ?? '';
    }
    if (!categoryIds.includes(category)) { result.skippedUnmapped += 1; continue; }
    workers[category] += 1;
    for (const { def, column } of mapped) {
      if (column < 0) continue;
      const raw = row[column] ?? null;
      let value = toAmount(raw);
      if (value === null) { if (raw !== null) result.notNumbers += 1; continue; }
      if (value < 0) { result.negatives += 1; value = Math.abs(value); }
      const scope = def.perCategory ? category : scopesFor(def, catalogue)[0];
      (sums[def.id] ??= {})[scope] = (sums[def.id]?.[scope] ?? 0) + value;
    }
  }

  const totalWorkers = Object.values(workers).reduce((sum, count) => sum + count, 0);
  const headcount = inputMeasures(catalogue).find((def) => def.unit === 'count');
  for (const { def, column } of mapped) {
    for (const scope of scopesFor(def, catalogue)) {
      const count = def.perCategory ? workers[scope] ?? 0 : totalWorkers;
      let value: number;
      if (def.unit === 'count') value = column >= 0 ? sums[def.id]?.[scope] ?? 0 : def === headcount ? count : 0;
      else value = column >= 0 && count > 0 ? ((sums[def.id]?.[scope] ?? 0) / count) * factor : 0;
      values[def.id][scope] = round(value, def.unit);
      if (values[def.id][scope] !== 0) result.filled += 1;
    }
  }
  return result;
}

// ---------------------------------------------------------------- remembering the mapping

const storageKey = (facilityId: string) => `wage-platform:payroll-mapping:${facilityId}`;

/** The mapping used last time for this facility (a per-browser preference), or null. */
export function loadSavedMapping(facilityId: string): PayrollMapping | null {
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(storageKey(facilityId)) ?? 'null');
    return value && typeof value === 'object' && 'columns' in value && 'payPeriod' in value ? value as PayrollMapping : null;
  } catch { return null; }
}

export function saveMapping(facilityId: string, mapping: PayrollMapping): void {
  try { window.localStorage.setItem(storageKey(facilityId), JSON.stringify(mapping)); } catch { /* optional preference */ }
}

/** A saved mapping, kept only where its columns exist in this file; anything it does not cover comes from `suggested`. */
export function mergeSavedMapping(saved: PayrollMapping | null, suggested: PayrollMapping, headers: string[]): PayrollMapping {
  if (!saved) return suggested;
  const columns = { ...suggested.columns };
  for (const [measure, header] of Object.entries(saved.columns)) if (headers.includes(header)) columns[measure] = header;
  const categoryColumn = saved.categoryColumn && headers.includes(saved.categoryColumn) ? saved.categoryColumn : suggested.categoryColumn;
  return { columns, categoryColumn, defaultCategory: saved.defaultCategory || suggested.defaultCategory, categoryValues: { ...suggested.categoryValues, ...saved.categoryValues }, payPeriod: saved.payPeriod };
}
