import { useRef, useState } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, FileSpreadsheet, Upload } from 'lucide-react';
import type { TFunction } from 'i18next';
import { MAX_IMPORT_FILE_BYTES, parseReportWorkbook, type ImportIssue, type ImportResult } from '../../../shared/spreadsheet';
import { categoryLabelById, measureLabel, type MeasureCatalogue, type MeasureValues } from '../../../shared/measures';
import { Spinner } from '../../../shared/components/Loaders';

interface Props {
  catalogue: MeasureCatalogue;
  language: string;
  expected: { assignmentId: string; currency: string };
  t: TFunction<'supplier'>;
  onApply: (values: MeasureValues, count: number) => void;
  onClose: () => void;
}

/** Choose a filled-in Excel file, see what was read and what is wrong, and apply it only when it is clean. Nothing is saved before the confirm. */
export function ExcelImportDialog({ catalogue, language, expected, t, onApply, onClose }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState('');
  const [reading, setReading] = useState(false);
  const [problem, setProblem] = useState('');
  const [result, setResult] = useState<ImportResult | null>(null);

  const load = async (file: File | undefined) => {
    setProblem(''); setResult(null);
    if (!file) return;
    if (!/\.xlsx$/i.test(file.name)) { setProblem(t('excel.fileType')); return; }
    if (file.size > MAX_IMPORT_FILE_BYTES) { setProblem(t('excel.fileSize')); return; }
    setFileName(file.name); setReading(true);
    try { setResult(await parseReportWorkbook(await file.arrayBuffer(), expected, catalogue)); }
    catch { setProblem(t('excel.fileUnreadable')); }
    finally { setReading(false); }
  };

  const say = (issue: ImportIssue): string => t(`excel.${issue.key}`, { ...issue.params, ...(issue.measureId ? { measure: (() => { const def = catalogue.measures.find((item) => item.id === issue.measureId); return def ? measureLabel(def, language, t as never) : issue.measureId; })() } : {}), ...(issue.scopeId ? { scope: categoryLabelById(catalogue, issue.scopeId, language, t as never) } : {}) });
  const errors = result?.issues.filter((issue) => issue.level === 'error') ?? [];
  const warnings = result?.issues.filter((issue) => issue.level === 'warning') ?? [];

  return <div className="supplier-dialog-backdrop" onKeyDown={(event) => { if (event.key === 'Escape') onClose(); }}>
    <section className="supplier-dialog excel-dialog" role="dialog" aria-modal="true" aria-labelledby="excel-dialog-title">
      <span className="supplier-dialog-icon"><FileSpreadsheet size={22} /></span>
      <h2 id="excel-dialog-title">{t('excel.importTitle')}</h2>
      <p>{t('excel.importIntro')}</p>
      <div className="excel-pick"><button type="button" className="secondary-button" onClick={() => input.current?.click()} disabled={reading}><Upload size={15} />{t('excel.chooseFile')}</button><span>{fileName ? t('excel.readFrom', { name: fileName }) : t('excel.noFile')}</span>
        <input ref={input} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="sr-only" aria-label={t('excel.chooseFile')} onChange={(event) => { void load(event.target.files?.[0]); event.target.value = ''; }} /></div>
      {reading && <p className="excel-reading" role="status"><Spinner size={14} />{t('excel.reading')}</p>}
      {problem && <p className="wizard-error-note" role="alert">{problem}</p>}
      {result && <div className="excel-result" role="status">
        {result.ok && <p className="excel-ok"><CheckCircle2 size={16} />{t('excel.valuesRead', { count: result.filled })}</p>}
        {errors.length > 0 && <div className="excel-issues is-error"><strong><AlertCircle size={15} />{t('excel.errorsTitle')}</strong><ul>{errors.map((issue, index) => <li key={index}>{say(issue)}</li>)}</ul></div>}
        {warnings.length > 0 && <div className="excel-issues is-warning"><strong><AlertTriangle size={15} />{t('excel.warningsTitle')}</strong><ul>{warnings.map((issue, index) => <li key={index}>{say(issue)}</li>)}</ul></div>}
        {result.ok && <p className="excel-note">{t('excel.replaceNote')}</p>}
      </div>}
      <div className="wizard-buttons"><button className="secondary-button" type="button" onClick={onClose}>{t('cancel')}</button>
        <button className="primary-button" type="button" disabled={!result?.ok || !result.values} onClick={() => result?.values && onApply(result.values, result.filled)}>{t('excel.apply', { count: result?.filled ?? 0 })}</button></div>
    </section>
  </div>;
}
