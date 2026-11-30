import { useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, ShieldCheck, Upload, Users } from 'lucide-react';
import type { TFunction } from 'i18next';
import { categoryLabelById, inputMeasures, measureLabel, scopesFor, sectionTitle, type MeasureCatalogue, type MeasureValues } from '../../../shared/measures';
import { Spinner } from '../../../shared/components/Loaders';
import {
  MAX_PAYROLL_FILE_BYTES, PAY_PERIODS, calculatePayroll, detectHeaderRow, headersOf, loadSavedMapping, mergeSavedMapping, readPayrollFile,
  saveMapping, suggestCategoryValues, suggestMapping, type PayPeriod, type PayrollMapping, type Sheet,
} from '../services/payroll-import';

interface Props {
  catalogue: MeasureCatalogue;
  language: string;
  facilityId: string;
  currency: string;
  t: TFunction<'supplier'>;
  /** `format`: the kind of file read, for usage metrics. */
  onApply: (values: MeasureValues, count: number, format: 'xlsx' | 'csv') => void;
  onClose: () => void;
}

/**
 * Fill the report from the supplier's own payroll export (one row per worker, .xlsx or .csv). The file is read in
 * this browser and never uploaded; the supplier checks which column feeds which question, sees the result per
 * worker category, and only then applies it. The column choices are remembered for this facility.
 */
export function PayrollImportDialog({ catalogue, language, facilityId, currency, t, onApply, onClose }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState('');
  const [reading, setReading] = useState(false);
  const [problem, setProblem] = useState('');
  const [sheets, setSheets] = useState<Sheet[]>([]);
  const [sheetIndex, setSheetIndex] = useState(0);
  const [headerRow, setHeaderRow] = useState(0);
  const [mapping, setMapping] = useState<PayrollMapping | null>(null);
  const [remember, setRemember] = useState(true);
  const categoryIds = catalogue.categories.map((category) => category.id);
  const label = (id: string) => categoryLabelById(catalogue, id, language, t as never);

  const rows = sheets[sheetIndex]?.rows ?? [];
  const headers = useMemo(() => headersOf(rows, headerRow), [rows, headerRow]);

  /** New sheet or header row: suggest again, keeping what was remembered for this facility. */
  const prepare = (nextSheets: Sheet[], index: number, header?: number) => {
    const sheetRows = nextSheets[index]?.rows ?? [];
    const row = header ?? detectHeaderRow(sheetRows);
    const sheetHeaders = headersOf(sheetRows, row);
    const merged = mergeSavedMapping(loadSavedMapping(facilityId), suggestMapping(sheetHeaders, sheetRows, row, catalogue), sheetHeaders);
    setSheetIndex(index); setHeaderRow(row);
    setMapping({ ...merged, categoryValues: suggestCategoryValues(merged, sheetHeaders, sheetRows, row, categoryIds) });
  };

  const load = async (file: File | undefined) => {
    setProblem(''); setSheets([]); setMapping(null);
    if (!file) return;
    if (!/\.(xlsx|csv)$/i.test(file.name)) { setProblem(t('payroll.fileType')); return; }
    if (file.size > MAX_PAYROLL_FILE_BYTES) { setProblem(t('payroll.fileSize')); return; }
    setFileName(file.name); setReading(true);
    try {
      const read = await readPayrollFile(file);
      if (read.length === 0) { setProblem(t('payroll.empty')); return; }
      setSheets(read);
      // Start on the sheet with the most rows: payroll detail, not a cover or summary sheet.
      prepare(read, read.reduce((best, sheet, index) => (sheet.rows.length > read[best].rows.length ? index : best), 0));
    } catch { setProblem(t('payroll.unreadable')); }
    finally { setReading(false); }
  };

  const update = (patch: Partial<PayrollMapping>) => setMapping((current) => {
    if (!current) return current;
    const next = { ...current, ...patch };
    return 'categoryColumn' in patch ? { ...next, categoryValues: suggestCategoryValues(next, headers, rows, headerRow, categoryIds) } : next;
  });
  const setColumn = (measureId: string, header: string) => setMapping((current) => {
    if (!current) return current;
    const columns = { ...current.columns };
    if (header) columns[measureId] = header; else delete columns[measureId];
    return { ...current, columns };
  });

  const result = useMemo(() => (mapping ? calculatePayroll(rows, headerRow, headers, mapping, catalogue) : null), [mapping, rows, headerRow, headers, catalogue]);
  const workerTotal = result ? Object.values(result.workers).reduce((sum, count) => sum + count, 0) : 0;
  const measures = inputMeasures(catalogue);
  const mappedCount = mapping ? Object.keys(mapping.columns).length : 0;
  const canApply = !!result && workerTotal > 0 && mappedCount > 0;
  const format = (value: number, unit: string) => (unit === 'count' ? value.toLocaleString(language) : value.toLocaleString(language, { maximumFractionDigits: 2 }));

  const apply = () => {
    if (!result || !mapping || !canApply) return;
    if (remember) saveMapping(facilityId, mapping);
    onApply(result.values, result.filled, /\.csv$/i.test(fileName) ? 'csv' : 'xlsx');
  };

  return <div className="supplier-dialog-backdrop" onKeyDown={(event) => { if (event.key === 'Escape') onClose(); }}>
    <section className="supplier-dialog excel-dialog payroll-dialog" role="dialog" aria-modal="true" aria-labelledby="payroll-dialog-title">
      <span className="supplier-dialog-icon"><Users size={22} /></span>
      <h2 id="payroll-dialog-title">{t('payroll.title')}</h2>
      <p>{t('payroll.intro')}</p>
      <p className="payroll-privacy"><ShieldCheck size={15} />{t('payroll.privacy')}</p>
      <div className="excel-pick"><button type="button" className="secondary-button" onClick={() => input.current?.click()} disabled={reading}><Upload size={15} />{t('payroll.chooseFile')}</button><span>{fileName ? t('payroll.readFrom', { name: fileName }) : t('payroll.noFile')}</span>
        <input ref={input} type="file" accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="sr-only" aria-label={t('payroll.chooseFile')} onChange={(event) => { void load(event.target.files?.[0]); event.target.value = ''; }} /></div>
      {reading && <p className="excel-reading" role="status"><Spinner size={14} />{t('payroll.reading')}</p>}
      {problem && <p className="wizard-error-note" role="alert">{problem}</p>}

      {mapping && result && <div className="payroll-body">
        <div className="payroll-grid">
          {sheets.length > 1 && <label className="wizard-field"><span>{t('payroll.sheet')}</span>
            <select value={sheetIndex} onChange={(event) => prepare(sheets, Number(event.target.value))}>{sheets.map((sheet, index) => <option key={sheet.name} value={index}>{sheet.name} ({sheet.rows.length})</option>)}</select></label>}
          <label className="wizard-field"><span>{t('payroll.headerRow')}</span>
            <select value={headerRow} onChange={(event) => prepare(sheets, sheetIndex, Number(event.target.value))}>{rows.slice(0, 20).map((row, index) => <option key={index} value={index}>{t('payroll.rowOption', { row: index + 1, text: row.filter((cell) => cell !== null).slice(0, 4).join(' · ').slice(0, 60) })}</option>)}</select></label>
          <label className="wizard-field"><span>{t('payroll.payPeriod')}</span>
            <select value={mapping.payPeriod} onChange={(event) => update({ payPeriod: event.target.value as PayPeriod })}>{PAY_PERIODS.map((period) => <option key={period} value={period}>{t(`payroll.period.${period}`)}</option>)}</select>
            <small className="field-hint">{t('payroll.payPeriodHint')}</small></label>
        </div>

        <fieldset className="payroll-section"><legend>{t('payroll.categoriesTitle')}</legend>
          <label className="wizard-field"><span>{t('payroll.categoryColumn')}</span>
            <select value={mapping.categoryColumn ?? ''} onChange={(event) => update({ categoryColumn: event.target.value || null })}>
              <option value="">{t('payroll.noCategoryColumn')}</option>{headers.map((header) => <option key={header} value={header}>{header}</option>)}</select></label>
          {mapping.categoryColumn
            ? <div className="payroll-values">{Object.keys(mapping.categoryValues).map((value) => <label key={value} className="wizard-field"><span>“{value}”</span>
              <select value={mapping.categoryValues[value]} onChange={(event) => update({ categoryValues: { ...mapping.categoryValues, [value]: event.target.value } })}>
                <option value="">{t('payroll.leaveOut')}</option>{categoryIds.map((id) => <option key={id} value={id}>{label(id)}</option>)}</select></label>)}</div>
            : <label className="wizard-field"><span>{t('payroll.everyoneIs')}</span>
              <select value={mapping.defaultCategory} onChange={(event) => update({ defaultCategory: event.target.value })}>{categoryIds.map((id) => <option key={id} value={id}>{label(id)}</option>)}</select></label>}
        </fieldset>

        <fieldset className="payroll-section"><legend>{t('payroll.columnsTitle')}</legend>
          <p className="field-hint">{t('payroll.columnsHint')}</p>
          <div className="payroll-columns">{measures.map((def) => <label key={def.id} className="wizard-field">
            <span>{measureLabel(def, language, t as never)} <small>{(() => { const section = catalogue.sections.find((item) => item.id === def.section); return section ? sectionTitle(section, language, t as never) : def.section; })()}</small></span>
            <select value={mapping.columns[def.id] ?? ''} onChange={(event) => setColumn(def.id, event.target.value)}>
              <option value="">{def.unit === 'count' && def === measures.find((item) => item.unit === 'count') ? t('payroll.countRows') : t('payroll.notInFile')}</option>
              {headers.map((header) => <option key={header} value={header}>{header}</option>)}</select></label>)}</div>
        </fieldset>

        <div className="payroll-section" role="status"><h3>{t('payroll.resultTitle')}</h3>
          <p className="excel-ok"><CheckCircle2 size={16} />{t('payroll.workersRead', { count: workerTotal })} · {categoryIds.map((id) => `${label(id)}: ${result.workers[id] ?? 0}`).join(' · ')}</p>
          {(result.skippedTotals > 0 || result.skippedUnmapped > 0 || result.notNumbers > 0 || result.negatives > 0) && <div className="excel-issues is-warning"><strong><AlertTriangle size={15} />{t('payroll.noticeTitle')}</strong><ul>
            {result.skippedTotals > 0 && <li>{t('payroll.skippedTotals', { count: result.skippedTotals })}</li>}
            {result.skippedUnmapped > 0 && <li>{t('payroll.skippedUnmapped', { count: result.skippedUnmapped })}</li>}
            {result.notNumbers > 0 && <li>{t('payroll.notNumbers', { count: result.notNumbers })}</li>}
            {result.negatives > 0 && <li>{t('payroll.negatives', { count: result.negatives })}</li>}
          </ul></div>}
          <div className="payroll-preview"><table className="measure-table"><caption>{t('payroll.previewCaption', { currency })}</caption>
            <thead><tr><th scope="col">{t('measureColumn')}</th>{categoryIds.map((id) => <th key={id} scope="col">{label(id)}</th>)}</tr></thead>
            <tbody>{measures.filter((def) => mapping.columns[def.id] || def === measures.find((item) => item.unit === 'count')).map((def) => <tr key={def.id}><th scope="row">{measureLabel(def, language, t as never)}</th>
              {categoryIds.map((id) => <td key={id}>{def.perCategory ? format(result.values[def.id]?.[id] ?? 0, def.unit) : id === categoryIds[0] ? format(result.values[def.id]?.[scopesFor(def, catalogue)[0]] ?? 0, def.unit) : ''}</td>)}</tr>)}</tbody></table></div>
          <p className="excel-note">{t('payroll.replaceNote')}</p>
          <label className="payroll-remember"><input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} />{t('payroll.remember')}</label>
        </div>
      </div>}

      <div className="wizard-buttons"><button className="secondary-button" type="button" onClick={onClose}>{t('cancel')}</button>
        <button className="primary-button" type="button" disabled={!canApply} onClick={apply}>{t('payroll.apply', { count: result?.filled ?? 0 })}</button></div>
    </section>
  </div>;
}
