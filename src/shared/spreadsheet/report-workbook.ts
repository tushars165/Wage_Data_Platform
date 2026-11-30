import type { Cell } from 'exceljs';
import { FACILITY_SCOPE, computeAll, inputMeasures, scopesFor, sectionMeasures, type MeasureCatalogue, type MeasureDef, type MeasureValues } from '../measures';

/** Written into the Info sheet. An imported file must carry it, so a random spreadsheet is rejected. */
export const TEMPLATE_FORMAT = 'wage-report-v1';
export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
/** Marks the hidden technical row that holds the worker category ids. The importer finds it by this text, not by position. */
export const ID_ROW_MARKER = 'measure_id';

export interface ReportSheetContext { assignmentId: string; facilityId: string; facilityName: string; cycleId: string; cycleName: string; currency: string; }

/** Every visible string in the workbook, already translated, so the file matches the user's language. */
export interface ReportWorkbookText {
  reportSheet: string; infoSheet: string; assessmentSheet: string;
  banner: string; measureHeader: string; calculated: string; facilityAverage: string; invalidNumber: string;
  info: { facility: string; cycle: string; currency: string; generatedAt: string; instructionsTitle: string; instructions: string[] };
  measure: (id: string) => string; category: (id: string) => string; section: (id: string) => string;
}

export interface AssessmentSheet { title: string; rows: Array<[label: string, value: string | number]>; }

const FORMATS: Record<MeasureDef['unit'], string> = { count: '#,##0', hours: '#,##0.##', currency: '#,##0.00' };
const colLetter = (index: number): string => String.fromCharCode(64 + index);
const fill = (argb: string) => ({ type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb } });

/**
 * One worksheet "Report" with a row per question and a column per worker category, plus an "Info" sheet.
 * Question ids sit in a hidden column and category ids in a hidden row, so the importer reads values by id and
 * a supplier who inserts a row or moves a column does not break the import. Calculated rows are live Excel formulas.
 * When `values` is omitted, or every entered value is 0, the input cells are left empty (a blank template).
 */
export async function buildReportWorkbook(context: ReportSheetContext, text: ReportWorkbookText, catalogue: MeasureCatalogue, values?: MeasureValues, assessment?: AssessmentSheet): Promise<Blob> {
  const { default: ExcelJS } = await import('exceljs');
  const categories = catalogue.categories.map((category) => category.id);
  const computed = values ? computeAll(values, catalogue) : undefined;
  const hasEntries = !!values && inputMeasures(catalogue).some((def) => scopesFor(def, catalogue).some((scope) => (values[def.id]?.[scope] ?? 0) !== 0));

  const workbook = new ExcelJS.Workbook();
  workbook.created = new Date();
  const sheet = workbook.addWorksheet(text.reportSheet, { views: [{ state: 'frozen', xSplit: 2, ySplit: 3 }] });
  const valueColumn = (index: number) => 3 + index; // C, D, E ...
  sheet.getColumn(1).width = 18; sheet.getColumn(1).hidden = true;
  sheet.getColumn(2).width = 38;
  categories.forEach((_, index) => { sheet.getColumn(valueColumn(index)).width = 18; });
  const facilityColumn = valueColumn(categories.length);
  sheet.getColumn(facilityColumn).width = 20;

  // Row 1 (hidden): technical ids. Row 2: instructions. Row 3: visible headers.
  const idRow = sheet.getRow(1);
  idRow.getCell(1).value = ID_ROW_MARKER;
  categories.forEach((id, index) => { idRow.getCell(valueColumn(index)).value = id; });
  idRow.hidden = true;
  sheet.mergeCells(2, 2, 2, facilityColumn);
  sheet.getCell(2, 2).value = text.banner;
  sheet.getCell(2, 2).alignment = { wrapText: true, vertical: 'top' };
  sheet.getRow(2).height = 44;
  const header = sheet.getRow(3);
  header.getCell(2).value = text.measureHeader;
  categories.forEach((id, index) => { header.getCell(valueColumn(index)).value = text.category(id); });
  header.getCell(facilityColumn).value = text.facilityAverage;
  header.font = { bold: true }; header.fill = fill('FFDCE6F5');
  header.eachCell((cell) => { cell.alignment = { horizontal: cell.address.startsWith('B') ? 'left' : 'right', vertical: 'middle', wrapText: true }; });

  // Lay out rows first so formulas can refer to other rows by measure id.
  const rowOf = new Map<string, number>();
  let next = 4;
  const layout: Array<{ section: string } | { def: MeasureDef }> = [];
  for (const section of catalogue.sections) {
    layout.push({ section: section.id }); next += 1;
    for (const def of sectionMeasures(catalogue, section.id)) { rowOf.set(def.id, next); layout.push({ def }); next += 1; }
  }
  let rowIndex = 4;
  for (const item of layout) {
    const row = sheet.getRow(rowIndex);
    if ('section' in item) {
      row.getCell(2).value = text.section(item.section);
      row.font = { bold: true }; row.fill = fill('FFEEF1F6');
      for (let column = 2; column <= facilityColumn; column += 1) row.getCell(column).fill = fill('FFEEF1F6');
      rowIndex += 1; continue;
    }
    const { def } = item;
    row.getCell(1).value = def.id;
    row.getCell(2).value = def.kind === 'computed' ? `${text.measure(def.id)} (${text.calculated})` : text.measure(def.id);
    const scopes = scopesFor(def, catalogue);
    for (const scope of scopes) writeCell(row.getCell(scope === FACILITY_SCOPE ? valueColumn(0) : valueColumn(categories.indexOf(scope))), def, scope, { rowOf, computed, values, hasEntries, text });
    rowIndex += 1;
  }
  // Facility average column: shown for reference only. The importer never reads it.
  const range = (def: MeasureDef) => `${colLetter(valueColumn(0))}${rowOf.get(def.id)}:${colLetter(valueColumn(categories.length - 1))}${rowOf.get(def.id)}`;
  const headcount = catalogue.measures.find((def) => def.id === 'headcount');
  for (const def of catalogue.measures) {
    const rowNumber = rowOf.get(def.id);
    if (!rowNumber || !def.perCategory) continue;
    const cell = sheet.getCell(rowNumber, facilityColumn);
    const result = computed ? facilityResult(def, computed, categories) : undefined;
    if (def.unit === 'count') cell.value = { formula: `SUM(${range(def)})`, ...(result !== undefined ? { result } : {}) };
    else if (headcount && rowOf.get('headcount')) cell.value = { formula: `IFERROR(SUMPRODUCT(${range(def)},${range(headcount)})/SUM(${range(headcount)}),0)`, ...(result !== undefined ? { result } : {}) };
    cell.numFmt = FORMATS[def.unit]; cell.font = { italic: true, color: { argb: 'FF5F6B7A' } };
  }

  const info = workbook.addWorksheet(text.infoSheet);
  info.getColumn(1).width = 22; info.getColumn(2).width = 46; info.getColumn(3).width = 60;
  const infoRows: Array<[string, string, string]> = [
    ['format', TEMPLATE_FORMAT, ''], ['catalogueId', catalogue.id, ''], ['catalogueVersion', catalogue.version, ''],
    ['assignmentId', context.assignmentId, ''], ['facilityId', context.facilityId, text.info.facility], ['facility', context.facilityName, text.info.facility],
    ['cycleId', context.cycleId, text.info.cycle], ['cycle', context.cycleName, text.info.cycle], ['currency', context.currency, text.info.currency], ['generatedAt', new Date().toISOString(), text.info.generatedAt],
  ];
  infoRows.forEach(([key, value, note]) => { const row = info.addRow([key, value, note]); row.getCell(1).font = { bold: true }; });
  info.addRow([]);
  info.addRow([text.info.instructionsTitle]).font = { bold: true };
  text.info.instructions.forEach((line) => info.addRow([line]));

  if (assessment) {
    const results = workbook.addWorksheet(text.assessmentSheet);
    results.getColumn(1).width = 38; results.getColumn(2).width = 26;
    results.addRow([assessment.title]).font = { bold: true };
    assessment.rows.forEach(([label, value]) => results.addRow([label, value]));
  }

  const buffer = await workbook.xlsx.writeBuffer();
  return new Blob([buffer], { type: XLSX_MIME });
}

function facilityResult(def: MeasureDef, computed: MeasureValues, categories: string[]): number | undefined {
  if (!def.perCategory) return undefined;
  const amounts = categories.map((id) => computed[def.id]?.[id] ?? 0);
  if (def.unit === 'count') return amounts.reduce((sum, value) => sum + value, 0);
  const heads = categories.map((id) => computed.headcount?.[id] ?? 0);
  const total = heads.reduce((sum, value) => sum + value, 0);
  return total > 0 ? amounts.reduce((sum, value, index) => sum + value * (heads[index] ?? 0), 0) / total : 0;
}

interface CellContext { rowOf: Map<string, number>; computed: MeasureValues | undefined; values: MeasureValues | undefined; hasEntries: boolean; text: ReportWorkbookText; }

function writeCell(cell: Cell, def: MeasureDef, scope: string, ctx: CellContext): void {
  cell.numFmt = FORMATS[def.unit];
  cell.alignment = { horizontal: 'right' };
  if (def.kind === 'computed' && def.formula) {
    const column = cell.address.replace(/\d+/g, ''); // the column letter, e.g. C
    const term = (id: string) => `${column}${ctx.rowOf.get(id)}`;
    const formula = [def.formula.add.map(term).join('+'), ...(def.formula.subtract ?? []).map((id) => `-${term(id)}`)].join('');
    const result = ctx.computed?.[def.id]?.[scope];
    cell.value = { formula, ...(result !== undefined ? { result } : {}) };
    cell.font = { bold: true }; cell.fill = fill('FFF1F3F5');
    return;
  }
  const entered = ctx.values?.[def.id]?.[scope];
  if (ctx.hasEntries && entered !== undefined) cell.value = entered;
  cell.fill = fill('FFFFFBEA');
  const max = def.max ?? 50_000_000;
  cell.dataValidation = { type: def.unit === 'count' ? 'whole' : 'decimal', operator: 'between', allowBlank: true, formulae: [0, max], showErrorMessage: true, errorTitle: ctx.text.invalidNumber, error: `0 – ${max.toLocaleString()}` };
}

/** A plain one-sheet table, for summary exports. */
export async function buildTableWorkbook(sheetName: string, headers: string[], rows: Array<Array<string | number | null>>): Promise<Blob> {
  const { default: ExcelJS } = await import('exceljs');
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(sheetName.slice(0, 31), { views: [{ state: 'frozen', ySplit: 1 }] });
  const head = sheet.addRow(headers);
  head.font = { bold: true }; head.fill = fill('FFDCE6F5');
  rows.forEach((row) => sheet.addRow(row));
  headers.forEach((title, index) => { sheet.getColumn(index + 1).width = Math.min(40, Math.max(12, title.length + 4)); });
  const buffer = await workbook.xlsx.writeBuffer();
  return new Blob([buffer], { type: XLSX_MIME });
}

export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url; link.download = fileName; link.click();
  URL.revokeObjectURL(url);
}
