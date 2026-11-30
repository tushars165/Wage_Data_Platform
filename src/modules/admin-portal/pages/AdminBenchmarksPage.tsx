import { useEffect, useMemo, useRef, useState, type DragEvent, type FormEvent } from 'react';
import { Activity, AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Pencil, Plus, Scale, Search, SearchX, Trash2, Upload } from 'lucide-react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { FilterByLabel, FilterSelect } from '../../../shared/components/FilterSelect';
import { SortableTh } from '../../../shared/components/SortableTh';
import { useSortable } from '../../../shared/hooks/use-sortable';
import { useSession } from '../../../app/providers/SessionProvider';
import { getRecords } from '../../../shared/services/records';
import type { RegionalBenchmark } from '../../../shared/types';
import { benchmarkStatus, placeLabel, todayIso, type BenchmarkMiss, type BenchmarkStatus } from '../../../shared/utils/benchmarks';
import { AdminEmptyState, AdminModal, AdminPageHeader } from '../components/AdminPrimitives';
import { FieldError, useFieldValidation } from '../components/FieldError';
import { MAX_IMPORT_BYTES, applyBenchmarkImport, deleteBenchmark, getBenchmarks, getCoverage, parseAmount, planBenchmarkImport, saveBenchmark, templateCsv, type ImportPlan, type Message } from '../services/benchmark.service';
import { benchmarkSchema } from '../validation';
import { CountryLabel, CountrySelect } from '../../../shared/components/CountrySelect';
import { CountryFilter } from '../../../shared/components/CountryFilter';
import '../i18n';
import '../admin-portal.css';
import { newestFirst } from '../../../shared/utils/record-order';

const blankForm = { country: '', region: '', currency: '', monthlyLivingWage: '', effectiveFrom: '', effectiveTo: '', source: '', notes: '' };
type FormValues = typeof blankForm;
const missKey: Record<BenchmarkMiss, string> = { 'no-country': 'bench.missNoCountry', 'no-region': 'bench.missNoRegion', 'no-period': 'bench.missNoPeriod', 'no-currency': 'bench.missNoCurrency' };

/** Message keys may carry params; an empty `to` date means the record has no end date. */
function say(t: TFunction, message: Message): string {
  const params = { ...message.params };
  if (params.to === '') params.to = t('bench.openEnded') as string;
  return t(message.key, params) as string;
}
const money = (value: number, currency: string) => `${new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(value)} ${currency}`;

export function AdminBenchmarksPage() {
  const { t } = useTranslation('admin');
  const { user } = useSession();
  const [revision, setRevision] = useState(0);
  const [query, setQuery] = useState(''); const [country, setCountry] = useState('all'); const [status, setStatus] = useState<'all' | BenchmarkStatus>('all');
  const [page, setPage] = useState(1);
  const [mode, setMode] = useState<null | 'form' | 'delete' | 'import'>(null);
  const [selected, setSelected] = useState<RegionalBenchmark | null>(null);
  const [form, setForm] = useState<FormValues>(blankForm);
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');
  const fv = useFieldValidation(benchmarkSchema, form);
  const pageSize = 10;
  useEffect(() => { if (!notice) return undefined; const timer = window.setTimeout(() => setNotice(''), 6000); return () => window.clearTimeout(timer); }, [notice]);

  const all = useMemo(() => getBenchmarks(), [revision]); // eslint-disable-line react-hooks/exhaustive-deps
  const today = todayIso();
  const countries = [...new Set(all.map((item) => item.country))].sort();
  // Newest benchmark first until a column is sorted.
  const filtered = newestFirst(all).filter((item) => {
    const term = query.trim().toLowerCase();
    return (!term || `${item.country} ${item.region} ${item.source} ${item.currency}`.toLowerCase().includes(term)) && (country === 'all' || item.country === country) && (status === 'all' || benchmarkStatus(item, today) === status);
  });
  const { sorted, sort, toggle } = useSortable(filtered, {
    country: (r) => r.country, region: (r) => r.region, currency: (r) => r.currency, amount: (r) => r.monthlyLivingWage, from: (r) => r.effectiveFrom,
    to: (r) => r.effectiveTo ?? '9999-12-31', status: (r) => benchmarkStatus(r, today), source: (r) => r.source,
  });
  const toggleSort = (key: string) => { toggle(key); setPage(1); };
  const pageCount = Math.max(1, Math.ceil(sorted.length / pageSize));
  const visible = sorted.slice((page - 1) * pageSize, page * pageSize);
  const refresh = () => setRevision((value) => value + 1);

  const openCycle = getRecords('reportingCycles').filter((cycle) => cycle.status === 'open').sort((a, b) => b.startDate.localeCompare(a.startDate))[0];
  const coverage = useMemo(() => (openCycle ? getCoverage(user, openCycle.startDate) : []), [user, openCycle, revision]); // eslint-disable-line react-hooks/exhaustive-deps
  const covered = coverage.filter((row) => row.lookup.benchmark).length;

  const openCreate = () => { setSelected(null); setForm(blankForm); setFormError(''); fv.reset(); setMode('form'); };
  const openEdit = (item: RegionalBenchmark) => { setSelected(item); setForm({ country: item.country, region: item.region, currency: item.currency, monthlyLivingWage: String(item.monthlyLivingWage), effectiveFrom: item.effectiveFrom, effectiveTo: item.effectiveTo ?? '', source: item.source, notes: item.notes ?? '' }); setFormError(''); fv.reset(); setMode('form'); };
  const set = (name: keyof FormValues) => (event: { target: { value: string } }) => setForm((current) => ({ ...current, [name]: event.target.value }));
  const submit = (event: FormEvent) => {
    event.preventDefault(); setFormError('');
    if (!fv.check(event) || !user) return;
    const result = saveBenchmark(user, { country: form.country.trim(), region: form.region.trim(), currency: form.currency.trim().toUpperCase(), monthlyLivingWage: parseAmount(form.monthlyLivingWage), effectiveFrom: form.effectiveFrom, effectiveTo: form.effectiveTo || null, source: form.source.trim(), notes: form.notes.trim() }, selected?.id);
    if (!result.ok) { setFormError(say(t, result.error)); return; }
    setMode(null); setSelected(null); setNotice(t('bench.saved')); refresh(); setPage(1);
  };
  const confirmDelete = () => { if (user && selected && deleteBenchmark(user, selected.id)) { setNotice(t('bench.deleted')); refresh(); } setMode(null); setSelected(null); };
  const download = () => {
    const url = URL.createObjectURL(new Blob([templateCsv()], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a'); link.href = url; link.download = 'benchmarks-template.csv'; link.click(); URL.revokeObjectURL(url);
  };

  return <div className="admin-page">
    <AdminPageHeader title={t('bench.title')} subtitle={t('bench.intro')} action={<div className="admin-header-actions">
      <button type="button" className="admin-secondary-button" onClick={download}><Download size={16} />{t('bench.template')}</button>
      <button type="button" className="admin-secondary-button" onClick={() => setMode('import')}><Upload size={16} />{t('bench.upload')}</button>
      <button type="button" className="admin-primary-button" onClick={openCreate}><Plus size={16} />{t('bench.add')}</button></div>} />
    {notice && <p className="admin-toast" role="status">{notice}</p>}

    <section className="admin-card bench-how"><h2>{t('bench.howTitle')}</h2>
      <ol><li>{t('bench.howRegion')}</li><li>{t('bench.howCountry')}</li><li>{t('bench.howPeriod')}</li><li>{t('bench.howSnapshot')}</li></ol></section>

    <section className="admin-card admin-list-card">
      <div className="admin-list-toolbar"><label className="admin-search"><Search size={16} /><span className="sr-only">{t('bench.search')}</span><input value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} placeholder={t('bench.search')} /></label>
        <FilterByLabel>{t('filter')}</FilterByLabel>
        <CountryFilter label={t('countryFilter')} value={country} onChange={(next) => { setCountry(next); setPage(1); }} options={countries} allLabel={t('allCountries')} />
        <FilterSelect label={t('status')} icon={Activity} value={status} onChange={(event) => { setStatus(event.target.value as 'all' | BenchmarkStatus); setPage(1); }}><option value="all">{t('allStatuses')}</option>{(['current', 'upcoming', 'expired'] as const).map((item) => <option key={item} value={item}>{t(`bench.${item}`)}</option>)}</FilterSelect>
      </div>
      {visible.length === 0
        ? (all.length === 0
          ? <AdminEmptyState icon={Scale} text={t('bench.empty')} description={t('bench.emptyDesc')} action={<button type="button" className="admin-primary-button" onClick={() => setMode('import')}><Upload size={16} />{t('bench.upload')}</button>} />
          : <AdminEmptyState icon={SearchX} variant="search" text={t('bench.noResults')} description={t('noResultsDesc')} action={<button type="button" className="admin-secondary-button" onClick={() => { setQuery(''); setCountry('all'); setStatus('all'); }}>{t('clearFilters')}</button>} />)
        : <div className="admin-table-scroll"><table className="admin-table bench-table"><thead><tr>
          <SortableTh label={t('bench.country')} sortKey="country" sort={sort} onToggle={toggleSort} /><SortableTh label={t('bench.region')} sortKey="region" sort={sort} onToggle={toggleSort} />
          <SortableTh label={t('bench.amount')} sortKey="amount" sort={sort} onToggle={toggleSort} /><SortableTh label={t('bench.from')} sortKey="from" sort={sort} onToggle={toggleSort} />
          <SortableTh label={t('bench.to')} sortKey="to" sort={sort} onToggle={toggleSort} /><SortableTh label={t('status')} sortKey="status" sort={sort} onToggle={toggleSort} />
          <SortableTh label={t('bench.source')} sortKey="source" sort={sort} onToggle={toggleSort} /><th>{t('bench.actions')}</th></tr></thead>
          <tbody>{visible.map((item) => { const state = benchmarkStatus(item, today); return <tr key={item.id}>
            <td><strong><CountryLabel country={item.country} /></strong></td><td>{item.region || <span className="bench-wide">{t('bench.countryWide')}</span>}</td>
            <td className="bench-num">{money(item.monthlyLivingWage, item.currency)}</td><td className="bench-num">{item.effectiveFrom}</td>
            <td className="bench-num">{item.effectiveTo ?? <span className="bench-wide">{t('bench.openEnded')}</span>}</td>
            <td><span className={`admin-status bench-${state}`}>{t(`bench.${state}`)}</span></td>
            <td>{item.source}{item.illustrative && <small className="bench-sample">{t('bench.sampleTag')}</small>}</td>
            <td><div className="admin-row-actions"><button type="button" title={t('edit')} aria-label={`${t('edit')} ${placeLabel(item)}`} onClick={() => openEdit(item)}><Pencil size={15} /></button>
              <button type="button" title={t('bench.delete')} aria-label={`${t('bench.delete')} ${placeLabel(item)}`} onClick={() => { setSelected(item); setMode('delete'); }}><Trash2 size={15} /></button></div></td></tr>; })}</tbody></table></div>}
      <div className="admin-pagination"><span>{t('page', { current: page, total: pageCount })} · {filtered.length}</span><div><button type="button" disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>{t('previous')}</button><button type="button" disabled={page >= pageCount} onClick={() => setPage((value) => Math.min(pageCount, value + 1))}>{t('next')}</button></div></div>
    </section>

    <section className="admin-card admin-list-card bench-coverage"><div className="admin-card-heading"><div><h2>{t('bench.coverageTitle')}</h2>
      <p>{openCycle ? t('bench.coverageIntro', { cycle: openCycle.name, date: openCycle.startDate }) : t('bench.noOpenCycle')}</p></div>
      {coverage.length > 0 && <span className={`admin-status ${covered === coverage.length ? 'bench-current' : 'bench-expired'}`}>{t('bench.coverageCount', { count: covered, total: coverage.length })}</span>}</div>
      {coverage.length > 0 && <div className="admin-table-scroll"><table className="admin-table"><thead><tr><th>{t('bench.facility')}</th><th>{t('bench.place')}</th><th>{t('bench.used')}</th></tr></thead><tbody>
        {coverage.map((row) => <tr key={row.facilityId}><td><strong>{row.facilityName}</strong></td><td>{row.place}</td>
          <td>{row.lookup.benchmark
            ? <span className="bench-hit"><CheckCircle2 size={15} aria-hidden="true" />{money(row.lookup.benchmark.monthlyLivingWage, row.lookup.benchmark.currency)} <small>{t(row.lookup.level === 'region' ? 'bench.matchRegion' : 'bench.matchCountry')}</small></span>
            : <span className="bench-miss"><AlertTriangle size={15} aria-hidden="true" />{t(missKey[row.lookup.miss])}</span>}</td></tr>)}</tbody></table></div>}
    </section>

    {mode === 'form' && <AdminModal icon={Scale} title={t(selected ? 'bench.edit' : 'bench.add')} closeLabel={t('cancel')} onClose={() => setMode(null)}>
      <form className="admin-form-grid" noValidate onSubmit={submit}>
        <label><span>{t('bench.country')}</span><CountrySelect {...fv.bind('country')} value={form.country} onChange={(country) => setForm((current) => ({ ...current, country }))} /><FieldError name="country" message={fv.errors.country} t={t} /></label>
        <label><span>{t('bench.region')}</span><input maxLength={80} {...fv.bind('region')} value={form.region} onChange={set('region')} /><small className="field-hint">{t('bench.regionHint')}</small><FieldError name="region" message={fv.errors.region} t={t} /></label>
        <label><span>{t('bench.currency')}</span><input maxLength={3} autoCapitalize="characters" placeholder="EUR" {...fv.bind('currency')} value={form.currency} onChange={set('currency')} /><FieldError name="currency" message={fv.errors.currency} t={t} /></label>
        <label><span>{t('bench.amount')}</span><input inputMode="decimal" {...fv.bind('monthlyLivingWage')} value={form.monthlyLivingWage} onChange={set('monthlyLivingWage')} /><FieldError name="monthlyLivingWage" message={fv.errors.monthlyLivingWage} t={t} /></label>
        <label><span>{t('bench.from')}</span><input type="date" {...fv.bind('effectiveFrom')} value={form.effectiveFrom} onChange={set('effectiveFrom')} /><FieldError name="effectiveFrom" message={fv.errors.effectiveFrom} t={t} /></label>
        <label><span>{t('bench.toOptional')}</span><input type="date" {...fv.bind('effectiveTo')} value={form.effectiveTo} onChange={set('effectiveTo')} /><FieldError name="effectiveTo" message={fv.errors.effectiveTo} t={t} /></label>
        <label className="admin-form-wide"><span>{t('bench.source')}</span><input maxLength={120} {...fv.bind('source')} value={form.source} onChange={set('source')} /><FieldError name="source" message={fv.errors.source} t={t} /></label>
        <label className="admin-form-wide"><span>{t('bench.notes')}</span><input maxLength={240} {...fv.bind('notes')} value={form.notes} onChange={set('notes')} /><FieldError name="notes" message={fv.errors.notes} t={t} /></label>
        {formError && <p className="admin-form-error" role="alert">{formError}</p>}
        <div className="admin-form-actions"><button type="button" className="admin-secondary-button" onClick={() => setMode(null)}>{t('cancel')}</button><button className="admin-primary-button" type="submit">{t(selected ? 'save' : 'create')}</button></div>
      </form></AdminModal>}

    {mode === 'delete' && selected && <AdminModal icon={Trash2} title={t('bench.deleteTitle')} closeLabel={t('cancel')} onClose={() => setMode(null)}>
      <p>{t('bench.deleteBody', { place: placeLabel(selected), from: selected.effectiveFrom })}</p>
      <div className="admin-form-actions"><button type="button" className="admin-secondary-button" onClick={() => setMode(null)}>{t('cancel')}</button><button type="button" className="admin-primary-button danger" onClick={confirmDelete}>{t('bench.deleteYes')}</button></div></AdminModal>}

    {mode === 'import' && <ImportDialog onClose={() => setMode(null)} onDone={(text) => { setNotice(text); refresh(); setPage(1); setMode(null); }} />}
  </div>;
}

function ImportDialog({ onClose, onDone }: { onClose: () => void; onDone: (notice: string) => void }) {
  const { t } = useTranslation('admin');
  const { user } = useSession();
  const [fileName, setFileName] = useState('');
  const [text, setText] = useState('');
  const [autoClose, setAutoClose] = useState(true);
  const [fileError, setFileError] = useState('');
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const plan: ImportPlan | null = useMemo(() => (text ? planBenchmarkImport(text, getBenchmarks(), { autoClose }) : null), [text, autoClose]);

  const load = async (file: File | undefined) => {
    setFileError('');
    if (!file) return;
    if (!/\.csv$/i.test(file.name) && file.type !== 'text/csv') { setFileError(t('bench.notCsv')); return; }
    if (file.size > MAX_IMPORT_BYTES) { setFileError(t('bench.fileTooBig')); return; }
    try { setText(await file.text()); setFileName(file.name); } catch { setFileError(t('bench.fileUnreadable')); }
  };
  const onDrop = (event: DragEvent) => { event.preventDefault(); setDragging(false); void load(event.dataTransfer.files[0]); };
  const confirm = () => {
    if (!plan || !user) return;
    const result = applyBenchmarkImport(user, plan, fileName);
    if (!result.ok) { setFileError(t('browserStorageError')); return; }
    onDone(t('bench.importDone', { added: result.added, closed: result.closed }));
  };

  return <AdminModal wide icon={FileSpreadsheet} title={t('bench.importTitle')} subtitle={t('bench.importIntro')} closeLabel={t('cancel')} onClose={onClose}>
    <div className={`bench-drop${dragging ? ' dragging' : ''}`} onDragOver={(event) => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={onDrop}>
      <Upload size={22} aria-hidden="true" />
      <div><strong>{fileName || t('bench.dropTitle')}</strong><p>{t('bench.columnsHint')}</p></div>
      <button type="button" className="admin-secondary-button" onClick={() => input.current?.click()}>{t('bench.chooseFile')}</button>
      <input ref={input} type="file" accept=".csv,text/csv" className="sr-only" aria-label={t('bench.chooseFile')} onChange={(event) => { void load(event.target.files?.[0]); event.target.value = ''; }} />
    </div>
    {fileError && <p className="admin-form-error" role="alert">{fileError}</p>}
    <label className="bench-check"><input type="checkbox" checked={autoClose} onChange={(event) => setAutoClose(event.target.checked)} /><span>{t('bench.autoClose')}</span></label>
    {plan?.headerError && <p className="admin-form-error" role="alert">{say(t, plan.headerError)}</p>}
    {plan && !plan.headerError && <>
      <div className="bench-summary" role="status"><span className="admin-status bench-current">{t('bench.summaryValid', { count: plan.validCount })}</span>
        {plan.errorCount > 0 && <span className="admin-status bench-expired">{t('bench.summaryErrors', { count: plan.errorCount })}</span>}
        {plan.closeCount > 0 && <span className="admin-status bench-upcoming">{t('bench.summaryCloses', { count: plan.closeCount })}</span>}</div>
      <div className="admin-table-scroll bench-preview"><table className="admin-table"><thead><tr><th>{t('bench.row')}</th><th>{t('bench.place')}</th><th>{t('bench.amount')}</th><th>{t('bench.from')}</th><th>{t('bench.to')}</th><th>{t('bench.result')}</th></tr></thead><tbody>
        {plan.rows.map((row) => { const v = row.values; return <tr key={row.line} className={row.errors.length ? 'bench-row-error' : ''}>
          <td className="bench-num">{row.line}</td><td>{v.country ? placeLabel({ country: v.country, region: v.region ?? '' }) : '-'}</td>
          <td className="bench-num">{v.monthlyLivingWage && Number.isFinite(v.monthlyLivingWage) ? money(v.monthlyLivingWage, v.currency ?? '') : '-'}</td><td className="bench-num">{v.effectiveFrom || '-'}</td><td className="bench-num">{v.effectiveTo ?? t('bench.openEnded')}</td>
          <td>{row.errors.length === 0
            ? <span className="bench-hit"><CheckCircle2 size={15} aria-hidden="true" />{t('bench.ready')}{row.closes.map((close) => <small key={close.id}>{t('bench.willClose', { place: close.label, date: close.newEnd })}</small>)}</span>
            : <span className="bench-miss"><AlertTriangle size={15} aria-hidden="true" /><span>{row.errors.map((error) => say(t, error)).join(' ')}</span></span>}</td></tr>; })}</tbody></table></div>
      {plan.errorCount > 0 && plan.validCount > 0 && <p className="bench-skip">{t('bench.skipNote', { count: plan.errorCount })}</p>}
    </>}
    <div className="admin-form-actions"><button type="button" className="admin-secondary-button" onClick={onClose}>{t('cancel')}</button>
      <button type="button" className="admin-primary-button" disabled={!plan || !!plan.headerError || plan.validCount === 0} onClick={confirm}>{t('bench.importN', { count: plan?.validCount ?? 0 })}</button></div>
  </AdminModal>;
}
