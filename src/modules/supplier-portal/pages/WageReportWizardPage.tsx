import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, RotateCcw, ArrowLeft, ArrowRight, Banknote, CalendarClock, CalendarX2, Check, CheckCircle2, ChevronDown, ClipboardCheck, Clock3, Coins, Copy, UsersRound, Download, Factory, FileSpreadsheet, Gift, Globe2, Info, Paperclip, Receipt, Save, Send, ShieldAlert, Users, type LucideIcon } from 'lucide-react';
import { zodResolver } from '@hookform/resolvers/zod';
import type { FieldPath, Resolver } from 'react-hook-form';
import type { TFunction } from 'i18next';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useSession } from '../../../app/providers/SessionProvider';
import { afterPendingSaves, getRecords, refreshRecords, upsertRecord } from '../../../shared/services/records';
import { trackUsage } from '../../../shared/services/usage-events';
import { useEditingTime } from '../../../shared/hooks/use-editing-time';
import { getReportId, getSupplierAssignments, formValuesFromReport, previousReportValues, reportFromForm, saveSharedReportDraft } from '../services/wage-report.service';
import { buildFormSchema, emptyFormValues, sectionFieldPaths, type WageReportFormValues } from '../types/wage-report-form';
import { OTHER_DOCUMENT, catalogueFor, categoryLabel, checkMeasureEntries, computeAll, documentLabel, documentTypes, facilityTotals, measureLabel, sectionHint, sectionMeasures, sectionTitle, type MeasureCatalogue, type MeasureIssue, type MeasureValues } from '../../../shared/measures';
import { MeasureTable, cellKey, currencyText } from '../components/MeasureTable';
import { ExcelImportDialog } from '../components/ExcelImportDialog';
import { PayrollImportDialog } from '../components/PayrollImportDialog';
import { buildReportWorkbook, downloadBlob, reportWorkbookText } from '../../../shared/spreadsheet';
import { SupportingDocumentsPanel } from '../components/SupportingDocumentsPanel';
import { EmptyState } from '../../../shared/components/EmptyState';
import { Skeleton, Spinner } from '../../../shared/components/Loaders';
import { getDaysUntil, type SupplierCycleRow } from '../services/supplier-dashboard.service';
import { computeAssessment, lookupBenchmarkFor } from '../services/assessment.service';
import { QualityChecks } from '../../../shared/components/QualityChecks';
import { checkReportQuality, hasBlockingIssues, qualityContextFor } from '../../../shared/quality';
import { isReportLocked } from '../../../shared/utils/report-status';
import '../../../shared/components/workflow.css';
import '../i18n';
import '../supplier-portal.css';

const sectionIcons: Record<string, LucideIcon> = { workers: Users, hours: Clock3, pay: Banknote, allowances: Coins, inKind: Gift, deductions: Receipt };
interface WizardStep { id: string; title: string; hint: string; icon: LucideIcon; }
/** One step per template section, between the facility step and the review step. Titles are already in the active language. */
function buildSteps(catalogue: MeasureCatalogue, language: string, t: TFunction<'supplier'>): WizardStep[] {
  return [
    { id: 'info', title: t('stepInfo'), hint: t('stepInfoHint'), icon: Factory },
    ...catalogue.sections.map((section) => ({ id: section.id, title: sectionTitle(section, language, t as never), hint: sectionHint(section, language, t as never), icon: sectionIcons[section.id] ?? Coins })),
    { id: 'documents', title: t('stepDocuments'), hint: t('stepDocumentsHint'), icon: Paperclip },
    { id: 'review', title: t('stepReview'), hint: t('stepReviewHint'), icon: ClipboardCheck },
  ];
}

function errorMessage(message: string | undefined, t: TFunction<'supplier'>): string | null {
  if (!message) return null;
  return message.startsWith('validation.') ? t(message) : t('validation.invalidValue');
}

export function WageReportWizardPage() {
  const { t, i18n } = useTranslation('supplier');
  const language = i18n.language;
  const { user } = useSession();
  const { id: routeId } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const rows = useMemo(() => getSupplierAssignments(user), [user]);
  const routeReport = rows.find((row) => row.report?.id === routeId)?.report;
  const initialRow = routeReport ? rows.find((row) => row.assignment.id === routeReport.assignmentId) : rows.find((row) => row.assignment.id === searchParams.get('assignmentId'));
  // The template (and so the form's fields and validation) depends on the cycle, or on the report if it was already started.
  const catalogueRef = useRef(catalogueFor({ report: initialRow?.report, cycle: initialRow?.cycle }));
  const form = useForm<WageReportFormValues>({
    resolver: ((values, context, options) => zodResolver(buildFormSchema(catalogueRef.current))(values, context, options)) as Resolver<WageReportFormValues>,
    mode: 'onBlur',
    defaultValues: { ...emptyFormValues(catalogueRef.current), ...(initialRow ? { assignmentId: initialRow.assignment.id } : {}) },
  });
  const { register, watch, getValues, setValue, trigger, formState: { errors } } = form;
  const assignmentId = watch('assignmentId');
  const row = rows.find((item) => item.assignment.id === assignmentId) ?? initialRow;
  const catalogue = useMemo(() => catalogueFor({ report: row?.report, cycle: row?.cycle }), [row?.assignment.id, row?.report?.catalogueVersion, row?.cycle.templateVersion]); // eslint-disable-line react-hooks/exhaustive-deps
  catalogueRef.current = catalogue;
  const steps = useMemo(() => buildSteps(catalogue, language, t), [catalogue, language, t]);
  const lastStep = steps.length - 1;
  const [step, setStep] = useState(() => searchParams.get('step') === 'review' ? lastStep : 0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [lastSaved, setLastSaved] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  // Furthest step reached (steps up to it can be opened from the list) and the steps whose problems are shown.
  const [maxVisited, setMaxVisited] = useState(() => searchParams.get('step') === 'review' ? lastStep : 0);
  const [checkedSteps, setCheckedSteps] = useState<Set<string>>(() => new Set());
  const [fillOpen, setFillOpen] = useState(false);
  const fillMenu = useRef<HTMLDivElement>(null);
  const [showSubmitConfirm, setShowSubmitConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [docsRevision, setDocsRevision] = useState(0);
  const [showImport, setShowImport] = useState(false);
  const [showPayroll, setShowPayroll] = useState(false);
  const [excelNotice, setExcelNotice] = useState('');

  useEffect(() => {
    if (!row || !user) { setLoading(false); return; }
    const currency = lookupBenchmarkFor(row.facility, row.cycle).benchmark?.currency ?? getRecords('regionalBenchmarks').find((benchmark) => benchmark.country === row.facility.country)?.currency;
    const base = { ...(row.report ? formValuesFromReport(row.report, row.assignment, catalogue) : emptyFormValues(catalogue)), assignmentId: row.assignment.id, ...(currency ? { currency } : {}) };
    form.reset(base);
    // A report already started can be opened at any step; a new one is filled in order.
    setMaxVisited((value) => row.report ? steps.length - 1 : value);
    setCheckedSteps(new Set());
    setLastSaved(row.report?.updatedAt ?? null);
    setSaveError(null);
    setLoading(false);
  }, [row?.assignment.id, user?.id, catalogue.version]);

  useEffect(() => { setMaxVisited((value) => Math.max(value, step)); }, [step]);
  useEffect(() => {
    if (!fillOpen) return undefined;
    const close = (event: MouseEvent) => { if (!fillMenu.current?.contains(event.target as Node)) setFillOpen(false); };
    const esc = (event: KeyboardEvent) => { if (event.key === 'Escape') setFillOpen(false); };
    document.addEventListener('mousedown', close); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [fillOpen]);

  // Autosave: save shortly after the user stops typing, and flush a pending change when leaving the page.
  const autosaveTimer = useRef<number>(0);
  const autosavePending = useRef(false);
  const latestSave = useRef<() => Promise<boolean>>(async () => false);
  // Active editing time on this report, for the impact metrics (only minutes are sent).
  const editingTime = useEditingTime(row?.report && !isReportLocked(row.report.status) ? row.report.id : undefined);
  useEffect(() => {
    const subscription = form.watch((_values, info) => {
      if (info.type !== 'change') return;
      autosavePending.current = true;
      window.clearTimeout(autosaveTimer.current);
      autosaveTimer.current = window.setTimeout(() => { autosavePending.current = false; void latestSave.current(); }, 1200);
    });
    return () => {
      subscription.unsubscribe();
      window.clearTimeout(autosaveTimer.current);
      if (autosavePending.current) { autosavePending.current = false; void latestSave.current(); }
    };
  }, [row?.assignment.id, user?.id]);

  const saveDraft = async (): Promise<boolean> => {
    if (!row || !user || !user.supplierId) return false;
    setSaving(true);
    setSaveError(null);
    const values = { ...getValues(), assignmentId: row.assignment.id };
    const report = reportFromForm(user, row, values, catalogue);
    const updatedAt = new Date().toISOString();
    const saved = saveSharedReportDraft({ ...report, updatedAt });
    setSaving(false);
    if (!saved) { setSaveError(t('sharedStorageUnavailable')); return false; }
    setLastSaved(updatedAt);
    return true;
  };

  latestSave.current = saveDraft;

  const advance = async () => {
    const current = steps[step];
    if (current && current.id !== 'review') {
      const fields = current.id === 'info' ? ['assignmentId'] : sectionFieldPaths(catalogue, current.id);
      const valid = await trigger(fields as FieldPath<WageReportFormValues>[]);
      if (!valid) return;
      // The step's answers as a whole: hours and pay for every category with workers, and so on (shared rules).
      if (checkMeasureEntries(getValues('values'), catalogue).some((issue) => issue.section === current.id)) {
        setCheckedSteps((value) => new Set(value).add(current.id));
        return;
      }
    }
    if (step < lastStep) {
      await saveDraft();
      setStep((value) => Math.min(value + 1, lastStep));
    }
  };
  const goBack = () => setStep((current) => Math.max(0, current - 1));
  const openSubmitConfirm = async () => {
    setSubmitError('');
    if (!await trigger()) { setStep(0); return; }
    const entryIssues = checkMeasureEntries(getValues('values'), catalogue);
    if (entryIssues.length > 0) {
      setCheckedSteps(new Set(catalogue.sections.map((item) => item.id)));
      setSubmitError(t('rules.submitBlocked'));
      setStep(Math.max(0, steps.findIndex((item) => entryIssues.some((issue) => issue.section === item.id))));
      return;
    }
    if (hasBlockingIssues(qualityIssues)) { setSubmitError(t('qualityBlocked')); setStep(steps.findIndex((item) => item.id === 'review')); return; }
    if (missingDocs.length > 0) { setSubmitError(t('submitMissingDocuments', { list: missingDocs.map((item) => item.label).join(', ') })); setStep(steps.findIndex((item) => item.id === 'documents')); return; }
    setShowSubmitConfirm(true);
  };
  const confirmSubmit = async () => {
    setSubmitting(true);
    try { await doSubmit(); } finally { setSubmitting(false); }
  };
  const doSubmit = async () => {
    if (!row || !user) return;
    const saved = await saveDraft();
    if (!saved) { setSubmitError(t('submitSaveFailed')); return; }
    const report = reportFromForm(user, row, { ...getValues(), assignmentId: row.assignment.id }, catalogue);
    const submittedAt = new Date().toISOString();
    const submittedReport = { ...report, status: 'submitted' as const, updatedAt: submittedAt, submittedAt };
    if (!saveSharedReportDraft(submittedReport)) { setSubmitError(t('submitSaveFailed')); return; }
    // Save the assessment with the benchmark that applied on the cycle start date, so admins see the same result and later uploads cannot change it.
    const computed = computeAssessment(submittedReport, row.facility, row.cycle);
    if (computed.assessment) upsertRecord('wageAssessments', computed.assessment);
    // The server records the submission in the activity log; reload once the saves are through, to show it.
    void afterPendingSaves().then(refreshRecords).catch(() => undefined);
    editingTime.flush();
    setShowSubmitConfirm(false);
    navigate(`/supplier/assessments?reportId=${encodeURIComponent(report.id)}`, { state: { submissionSuccess: true } });
  };

  // Excel: the file carries this report's facility, cycle and currency, so it can only be imported back into the same report.
  const downloadExcel = async () => {
    if (!row) return;
    setExcelNotice('');
    try {
      const text = reportWorkbookText((key, options) => String(t(key as never, options as never)), catalogue, language);
      const blob = await buildReportWorkbook({ assignmentId: row.assignment.id, facilityId: row.facility.id, facilityName: row.facility.name, cycleId: row.cycle.id, cycleName: row.cycle.name, currency: getValues('currency') }, text, catalogue, getValues('values'));
      downloadBlob(blob, `wage-report-${row.facility.id}-${row.cycle.id}.xlsx`);
    } catch { setExcelNotice(t('excel.downloadFailed')); }
  };
  const applyImport = async (imported: MeasureValues, count: number, notice = t('excel.imported', { count })) => {
    setValue('values', imported, { shouldDirty: true });
    setShowImport(false);
    setShowPayroll(false);
    await saveDraft();
    setExcelNotice(notice);
  };

  const selectedReport = row?.report;
  if (!row || !user) return <CyclePicker rows={rows} t={t} />;
  if (selectedReport && isReportLocked(selectedReport.status)) return <div className="supplier-panel supplier-submitted-state"><span className="summary-icon green"><CheckCircle2 size={21} /></span><h1>{t(selectedReport?.status === 'approved' ? 'alreadyApproved' : 'alreadySubmitted')}</h1><p>{t(selectedReport?.status === 'approved' ? 'alreadyApprovedHint' : 'alreadySubmittedHint')}</p>{selectedReport?.reviewComment && selectedReport.status === 'approved' && <p className="review-approved-note">“{selectedReport.reviewComment}”</p>}<Link className="primary-button" to={`/supplier/assessments?reportId=${encodeURIComponent(selectedReport.id)}`}>{t('viewAssessment')}</Link><Link className="secondary-button" to="/supplier/reports">{t('backToReports')}</Link></div>;

  const selectedCurrency = watch('currency');
  // "Copy last cycle" is offered only while nothing has been entered, so it never overwrites answers.
  const enteredValues = watch('values');
  const formIsEmpty = Object.values(enteredValues ?? {}).every((scopes) => Object.values(scopes ?? {}).every((value) => !value));
  const previous = formIsEmpty ? previousReportValues(row, selectedCurrency, catalogue) : undefined;
  const computedValues = computeAll(watch('values') ?? {}, catalogue);
  const totals = facilityTotals(computedValues, catalogue);
  // Answers checked against the shared rules (the server runs the same ones on submit).
  const ruleIssues = checkMeasureEntries(enteredValues, catalogue);
  const issuesIn = (sectionId: string) => ruleIssues.filter((issue) => issue.section === sectionId);
  const describeIssue = (issue: MeasureIssue, cellOnly: boolean): string => {
    const def = catalogue.measures.find((item) => item.id === issue.measureId);
    const category = catalogue.categories.find((item) => item.id === issue.scope);
    const params = { ...issue.params, category: category ? categoryLabel(category, language, t as never) : '', measure: def ? measureLabel(def, language, t as never).toLowerCase() : '' };
    return cellOnly ? t(`rules.cell.${issue.code}`, params) : t(`rules.${issue.code}`, params);
  };
  const dueDays = getDaysUntil(row.cycle.dueDate);
  // Supporting documents: the template says which kinds are asked for and which are required.
  void docsRevision;
  const reportId = getReportId(row.assignment);
  const uploadedDocs = getRecords('supportingDocuments').filter((item) => item.reportId === reportId);
  const docRows = [...documentTypes(catalogue).map((kind) => ({ id: kind.id, required: kind.required })), { id: OTHER_DOCUMENT, required: false }]
    .map((kind) => ({ ...kind, label: documentLabel(kind.id, catalogue, language, t as never), count: uploadedDocs.filter((item) => item.category === kind.id).length }));
  const missingDocs = docRows.filter((kind) => kind.required && kind.count === 0);
  const documentsStep = steps.findIndex((item) => item.id === 'documents');
  // Data quality checks on the numbers as they stand (missing documents are listed separately below).
  const draftReport = reportFromForm(user, row, { ...getValues(), values: watch('values') ?? getValues('values'), assignmentId: row.assignment.id }, catalogue);
  const qualityIssues = checkReportQuality(draftReport, qualityContextFor(draftReport, { documentCategories: uploadedDocs.map((item) => item.category) })).filter((issue) => issue.code !== 'missing-documents' && issue.code !== 'no-workers');
  const returnedReview = selectedReport?.status === 'returned' ? selectedReport : undefined;
  const validationWarnings: string[] = [];
  for (const category of catalogue.categories) {
    const name = categoryLabel(category, language, t as never);
    const regular = computedValues.regularHours?.[category.id] ?? 0;
    if (regular > 0 && (computedValues.overtimeHours?.[category.id] ?? 0) > regular * 0.5) validationWarnings.push(t('warningOvertimeFor', { category: name }));
  }
  // Step states for the list: a visited step is done, or needs fixing; later steps are locked until reached.
  const stepState = (item: WizardStep, index: number): 'active' | 'done' | 'error' | 'open' | 'locked' => {
    if (index === step) return 'active';
    if (index > maxVisited) return 'locked';
    if (item.id === 'review') return 'open';
    if (item.id === 'documents') return missingDocs.length > 0 ? 'error' : 'done';
    if (item.id === 'info') return 'done';
    return issuesIn(item.id).length > 0 ? 'error' : 'done';
  };
  const countable = steps.filter((item) => item.id !== 'review');
  const doneCount = countable.filter((item) => stepState(item, steps.indexOf(item)) === 'done' || (steps.indexOf(item) === step && item.id !== 'documents' && issuesIn(item.id).length === 0 && step < maxVisited)).length;
  const stepPercent = Math.round((doneCount / countable.length) * 100);
  const currentStep = steps[step] ?? steps[0]!;
  const CurrentIcon = currentStep.icon;
  const section = catalogue.sections.find((item) => item.id === currentStep.id);
  const stepIssues = section && checkedSteps.has(section.id) ? issuesIn(section.id) : [];
  const shownIssues = currentStep.id === 'review' ? ruleIssues : stepIssues;
  const cellIssues = new Map(shownIssues.map((issue) => [cellKey(issue.measureId, issue.scope), describeIssue(issue, true)]));
  // After the workers step, categories without workers are faded (as long as some category has workers).
  const headcountSection = catalogue.measures.find((def) => def.id === 'headcount')?.section;
  const emptyCategories = catalogue.categories.filter((category) => !((computedValues.headcount?.[category.id] ?? 0) > 0)).map((category) => category.id);
  const mutedScopes = emptyCategories.length < catalogue.categories.length && currentStep.id !== headcountSection ? new Set(emptyCategories) : undefined;
  const savedTime = lastSaved ? new Date(lastSaved) : null;
  const savedText = savedTime ? (savedTime.toDateString() === new Date().toDateString() ? savedTime.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : savedTime.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })) : '';
  const has = (id: string) => catalogue.measures.some((def) => def.id === id);
  const tableProps = { catalogue, language, computed: computedValues, totals, currency: selectedCurrency, t };

  return <div className="supplier-wizard-page">
    <div className="supplier-wizard-head"><div><div className="eyebrow"><span className="pulse-dot" />{t('reportWizard')}</div><h1>{t('wageReport')}</h1><div className="wizard-context"><span><Factory size={14} />{row.facility.name}</span><span><Globe2 size={14} />{row.facility.region}, {row.facility.country}</span><span><CalendarClock size={14} />{row.cycle.name}</span></div></div><div className="wizard-head-actions"><button className="secondary-button" type="button" title={t('excel.downloadHint')} onClick={() => void downloadExcel()}><Download size={15} />{t('excel.download')}</button>
      <div className="fill-menu" ref={fillMenu}><button className="primary-button" type="button" aria-haspopup="menu" aria-expanded={fillOpen} onClick={() => setFillOpen((value) => !value)}><FileSpreadsheet size={15} />{t('fillFrom.button')}<ChevronDown size={15} /></button>
        {fillOpen && <div className="fill-menu-list" role="menu">
          <button type="button" role="menuitem" onClick={() => { setFillOpen(false); setShowImport(true); }}><FileSpreadsheet size={16} /><span><b>{t('fillFrom.excel')}</b><small>{t('fillFrom.excelHint')}</small></span></button>
          <button type="button" role="menuitem" onClick={() => { setFillOpen(false); setShowPayroll(true); }}><UsersRound size={16} /><span><b>{t('fillFrom.payroll')}</b><small>{t('fillFrom.payrollHint')}</small></span></button>
          {previous && <button type="button" role="menuitem" onClick={() => { setFillOpen(false); void applyImport(previous.values, previous.filled, t('copyLast.done', { count: previous.filled, cycle: previous.cycleName })); trackUsage('copy_last_used', { reportId: getReportId(row.assignment), fromReportId: previous.reportId }); }}><Copy size={16} /><span><b>{t('fillFrom.last')}</b><small>{t('fillFrom.lastHint', { cycle: previous.cycleName })}</small></span></button>}
        </div>}
      </div></div></div>
    {returnedReview && <div className="review-banner" role="status"><RotateCcw size={18} /><div><strong>{t('returnedBannerTitle')}</strong><p>{returnedReview.reviewComment ?? t('returnedBannerNoComment')}</p><small>{t('returnedBannerHint')}{returnedReview.reviewedAt ? ` · ${new Date(returnedReview.reviewedAt).toLocaleDateString()}` : ''}</small></div></div>}
    {excelNotice && <p className="excel-notice" role="status"><Info size={14} />{excelNotice}</p>}
    {showPayroll && <PayrollImportDialog catalogue={catalogue} language={language} facilityId={row.facility.id} currency={selectedCurrency} t={t} onApply={(imported, count, format) => { void applyImport(imported, count, t('payroll.imported', { count })); trackUsage('import_used', { reportId: getReportId(row.assignment), format }); }} onClose={() => setShowPayroll(false)} />}
    {showImport && <ExcelImportDialog catalogue={catalogue} language={language} expected={{ assignmentId: row.assignment.id, currency: selectedCurrency }} t={t} onApply={(imported, count) => void applyImport(imported, count)} onClose={() => setShowImport(false)} />}
    <div className="wizard-layout">
      <aside className="wizard-step-list">
        <div className="wizard-progress"><div className="wizard-progress-top"><strong>{t('stepCount', { current: step + 1, total: steps.length })}</strong><span>{t('rules.stepsDone', { done: doneCount, total: countable.length })}</span></div><div className="progress-track"><span style={{ width: `${stepPercent}%` }} /></div></div>
        {steps.map((item, index) => {
          const StepIcon = item.icon; const state = stepState(item, index);
          const problems = item.id === 'documents' ? missingDocs.length : issuesIn(item.id).length;
          return <button className={`wizard-step${state === 'active' ? ' active' : ''}${state === 'done' ? ' completed' : ''}${state === 'error' ? ' has-error' : ''}`} key={item.id} type="button" onClick={() => index <= maxVisited && setStep(index)} disabled={index > maxVisited} aria-current={state === 'active' ? 'step' : undefined}>
            <span className="wizard-step-mark">{state === 'done' ? <Check size={15} /> : state === 'error' ? <AlertCircle size={15} /> : <StepIcon size={15} />}</span>
            <span className="wizard-step-label"><b>{item.title}</b><small>{state === 'error' ? t('rules.toFix', { count: problems }) : String(index + 1).padStart(2, '0')}</small></span>
          </button>;
        })}
        <p className="wizard-autosave"><Info size={13} />{t('autosaveHint')}</p>
      </aside>
      <section className="supplier-panel wizard-form-panel">
        <div className="wizard-panel-heading"><span className="wizard-heading-icon"><CurrentIcon size={20} /></span><div><h2>{currentStep.title}</h2><p>{currentStep.hint}</p></div><span className="wizard-step-count">{t('stepCount', { current: step + 1, total: steps.length })}</span></div>
        {loading ? <div className="wizard-skeleton" role="status" aria-busy="true"><span className="sr-only">{t('loadingDraft')}</span><div className="wizard-form-grid">{[0, 1, 2, 3].map((index) => <div className="wizard-field" key={index}><Skeleton width="38%" height={12} /><Skeleton height={40} radius={5} style={{ marginTop: 8 }} /></div>)}</div><Skeleton height={64} radius={8} style={{ marginTop: 18 }} /></div> : <>
          {step === 0 && <div className="wizard-form-grid"><label className="wizard-field wizard-field-wide"><span>{t('assignedFacilityCycle')}</span><select {...register('assignmentId')} onChange={(event) => { register('assignmentId').onChange(event); const selected = rows.find((item) => item.assignment.id === event.target.value); if (selected) { setValue('currency', getRecords('regionalBenchmarks').find((benchmark) => benchmark.country === selected.facility.country)?.currency ?? 'USD'); setLastSaved(null); navigate(selected.report ? `/supplier/reports/${selected.report.id}` : `/supplier/reports/new?assignmentId=${encodeURIComponent(selected.assignment.id)}`, { replace: true }); } }} disabled={!!selectedReport}><option value="">{t('selectAssignment')}</option>{rows.filter((item) => item.cycle.status === 'open' || !!item.report).map((item) => { const unavailable = (isReportLocked(item.report?.status) || item.cycle.status !== 'open') && item.assignment.id !== row.assignment.id; return <option key={item.assignment.id} value={item.assignment.id} disabled={unavailable}>{item.facility.name} · {item.cycle.name}{unavailable ? ` — ${isReportLocked(item.report?.status) ? t('optionSubmitted') : t('optionClosed')}` : ''}</option>; })}</select><FieldError message={errors.assignmentId?.message} t={t} /></label>{row && <div className="assignment-summary"><div><span>{t('facility')}</span><strong>{row.facility.name}</strong></div><div><span>{t('countryRegion')}</span><strong>{row.facility.region}, {row.facility.country}</strong></div><div><span>{t('reportingPeriod')}</span><strong>{row.cycle.period} · {row.cycle.year}</strong></div><div><span>{t('dueDate')}</span><strong>{new Date(`${row.cycle.dueDate}T00:00:00`).toLocaleDateString()}</strong></div></div>}</div>}
          {section && <div className="measure-step">{stepIssues.length > 0 && <div className="wizard-alert" role="alert"><AlertCircle size={18} /><div><strong>{t('rules.stepTitle', { count: stepIssues.length })}</strong><ul>{stepIssues.map((issue) => <li key={`${issue.code}-${issue.measureId}-${issue.scope}`}>{describeIssue(issue, false)}</li>)}</ul></div></div>}<p className="measure-caption">{t('measureTableCaption', { currency: selectedCurrency })}</p><MeasureTable {...tableProps} measures={sectionMeasures(catalogue, section.id)} register={register} errors={errors} errorText={(message) => errorMessage(message, t)} cellIssues={cellIssues} mutedScopes={mutedScopes} />{catalogue.illustrative && <p className="measure-note"><Info size={13} />{t('illustrativeTemplate')}</p>}</div>}
          {currentStep.id === 'documents' && <div className="documents-step">
            <ul className="doc-checklist" aria-label={t('docChecklist')}>{docRows.filter((kind) => kind.id !== OTHER_DOCUMENT).map((kind) => <li key={kind.id} className={kind.count > 0 ? 'done' : kind.required ? 'missing' : ''}>
              <span className="doc-check-icon" aria-hidden="true">{kind.count > 0 ? <CheckCircle2 size={16} /> : <Paperclip size={15} />}</span>
              <span className="doc-check-name"><strong>{kind.label}</strong><small>{kind.required ? t('docRequired') : t('docOptional')}</small></span>
              <span className="doc-check-status">{kind.count > 0 ? t('docUploaded', { count: kind.count }) : kind.required ? t('docMissing') : t('docNone')}</span></li>)}</ul>
            <SupportingDocumentsPanel reportId={reportId} catalogue={catalogue} onChange={() => setDocsRevision((value) => value + 1)} />
          </div>}
          {currentStep.id === 'review' && ruleIssues.length > 0 && <div className="wizard-alert" role="alert"><AlertCircle size={18} /><div><strong>{t('rules.submitBlocked')}</strong><ul>{ruleIssues.map((issue) => { const target = steps.findIndex((item) => item.id === issue.section); return <li key={`${issue.code}-${issue.measureId}-${issue.scope}`}>{describeIssue(issue, false)} <button type="button" className="review-edit-link inline" onClick={() => { setCheckedSteps((value) => new Set(value).add(issue.section)); setStep(target); }}>{t('editStep', { step: target + 1 })}</button></li>; })}</ul></div></div>}
          {currentStep.id === 'review' && <div className="wizard-quality"><h3>{t('qualityTitle')}</h3><QualityChecks issues={qualityIssues} intro={t('qualityIntro')} /></div>}
          {currentStep.id === 'review' && <div className="review-summary"><div className="review-group"><h3>{t('facilityAndPeriod')}</h3><div className="review-row"><span>{t('facility')}</span><strong>{row.facility.name}</strong></div><div className="review-row"><span>{t('countryRegion')}</span><strong>{row.facility.region}, {row.facility.country}</strong></div><div className="review-row"><span>{t('reportingPeriod')}</span><strong>{row.cycle.name} · {row.cycle.period}</strong></div><button className="review-edit-link" type="button" onClick={() => setStep(0)}>{t('editStep', { step: 1 })}</button></div>{catalogue.sections.map((item, index) => <div className="review-group review-group-table" key={item.id}><h3>{sectionTitle(item, language, t as never)}</h3><MeasureTable {...tableProps} measures={sectionMeasures(catalogue, item.id)} cellIssues={cellIssues} mutedScopes={mutedScopes} /><button className="review-edit-link" type="button" onClick={() => setStep(index + 1)}>{t('editStep', { step: index + 2 })}</button></div>)}{validationWarnings.length > 0 && <div className="wizard-warning"><AlertCircle size={17} /><div><strong>{t('demoWarnings')}</strong><ul>{validationWarnings.map((warning) => <li key={warning}>{warning}</li>)}</ul></div></div>}<div className="review-group review-group-table"><h3>{t('supportingDocuments')}</h3>{docRows.filter((kind) => kind.required || kind.count > 0).map((kind) => <div className="review-row" key={kind.id}><span>{kind.label}{kind.required && <small className="doc-req-tag">{t('docRequired')}</small>}</span><strong className={kind.count === 0 ? 'doc-missing' : undefined}>{kind.count > 0 ? t('docUploaded', { count: kind.count }) : t('docMissing')}</strong></div>)}{uploadedDocs.length === 0 && !docRows.some((kind) => kind.required) && <div className="review-row"><span>{t('noDocuments')}</span><strong>0</strong></div>}<button className="review-edit-link" type="button" onClick={() => setStep(documentsStep)}>{t('editStep', { step: documentsStep + 1 })}</button></div></div>}
        </>}
        {submitError && <div className="wizard-alert wizard-alert-footer" role="alert"><AlertCircle size={18} /><p>{submitError}</p></div>}
        <div className="wizard-footer"><div className="wizard-save-status" aria-live="polite">{saving ? <span><Spinner size={14} />{t('saveStatus.saving')}</span> : saveError ? <span className="wizard-error-note"><AlertCircle size={14} />{saveError}</span> : savedText ? <span className="wizard-success-note"><CheckCircle2 size={14} />{t('saveStatus.saved', { time: savedText })}</span> : <span>{t('saveStatus.notSaved')}</span>}</div><div className="wizard-buttons">{step > 0 && <button className="secondary-button" type="button" onClick={goBack}><ArrowLeft size={15} />{t('previous')}</button>}<button className="secondary-button" type="button" onClick={() => void saveDraft()} disabled={saving}>{saving ? <Spinner size={14} /> : <Save size={15} />}{saving ? t('saving') : t('saveDraft')}</button>{step < lastStep ? <button className="primary-button" type="button" onClick={() => void advance()}>{t('continue')}<ArrowRight size={15} /></button> : <button className="primary-button" type="button" onClick={() => void openSubmitConfirm()}><CheckCircle2 size={15} />{t('submitReport')}</button>}</div></div>
        {showSubmitConfirm && <div className="supplier-dialog-backdrop"><section className="supplier-dialog" role="dialog" aria-modal="true" aria-labelledby="submit-dialog-title"><span className="supplier-dialog-icon"><Send size={22} /></span><h2 id="submit-dialog-title">{t('confirmSubmitTitle')}</h2><p>{t('confirmSubmitText')}</p><div className="supplier-dialog-summary"><span><Factory size={14} />{row.facility.name}</span><span><CalendarClock size={14} />{row.cycle.name}</span></div>{submitError && <p className="wizard-error-note" role="alert">{submitError}</p>}<div className="wizard-buttons"><button className="secondary-button" type="button" onClick={() => setShowSubmitConfirm(false)} disabled={submitting}>{t('cancel')}</button><button className={`primary-button${submitting ? ' btn-loading' : ''}`} type="button" onClick={() => void confirmSubmit()} disabled={submitting}>{submitting && <Spinner size={14} />}{submitting ? t('submitting') : t('confirmSubmit')}</button></div></section></div>}
      </section>
      <aside className="wizard-summary" aria-label={t('liveSummary')}>
        <section className="supplier-panel wizard-summary-card"><div className="supplier-panel-head"><div><h2>{t('liveSummary')}</h2><p>{t('illustrativeInputTotal')}</p></div></div>
          <div className="summary-rows">
            {has('headcount') && <div><span>{t('summaryHeadcount')}</span><strong>{(totals.headcount ?? 0).toLocaleString()}</strong></div>}
            {has('totalHours') && <div><span>{t('avgHoursPerWorker')}</span><strong>{(totals.totalHours ?? 0).toLocaleString()} {t('hoursUnit')}</strong></div>}
            {has('grossPay') && <div><span>{t('avgGrossPay')}</span><strong>{currencyText(totals.grossPay ?? 0, selectedCurrency)}</strong></div>}
            {has('totalDeductions') && <div><span>{t('avgDeductions')}</span><strong>{currencyText(totals.totalDeductions ?? 0, selectedCurrency)}</strong></div>}
            {has('netPay') && <div className="strong"><span>{t('avgNetPay')}</span><strong>{currencyText(totals.netPay ?? 0, selectedCurrency)}</strong></div>}
            {has('inKindTotal') && <div><span>{t('avgInKind')}</span><strong>{currencyText(totals.inKindTotal ?? 0, selectedCurrency)}</strong></div>}
          </div>
        </section>
        <section className="supplier-panel wizard-summary-card"><div className="supplier-panel-head"><div><h2>{t('dueDate')}</h2><p>{new Date(`${row.cycle.dueDate}T00:00:00`).toLocaleDateString()}</p></div><span className={`dash-due-pill${dueDays <= 7 ? ' urgent' : ''}`}>{dueDays < 0 ? t('overdue') : t('dueIn', { count: dueDays })}</span></div></section>
        <section className="supplier-panel wizard-summary-card"><div className="supplier-panel-head"><div><h2>{t('summaryChecks')}</h2></div><ShieldAlert size={17} /></div>
          {(() => {
            const todo = steps.map((item, index) => ({ item, index, count: item.id === 'documents' ? missingDocs.length : catalogue.sections.some((sec) => sec.id === item.id) ? issuesIn(item.id).length : 0 })).filter((entry) => entry.count > 0);
            if (todo.length === 0 && validationWarnings.length === 0) return <p className="summary-ok"><CheckCircle2 size={15} />{t('summaryAllGood')}</p>;
            return <>
              {todo.length > 0 && <div className="summary-todo"><span className="summary-todo-title">{t('rules.stillNeeded')}</span>{todo.map(({ item, index, count }) => <button type="button" key={item.id} disabled={index > maxVisited} onClick={() => { if (item.id !== 'documents') setCheckedSteps((value) => new Set(value).add(item.id)); setStep(index); }}><span>{item.title}</span><b>{t('rules.toFix', { count })}</b></button>)}</div>}
              {validationWarnings.length > 0 && <ul className="summary-warnings">{validationWarnings.map((warning) => <li key={warning}>{warning}</li>)}</ul>}
            </>;
          })()}
        </section>
      </aside>
    </div>
  </div>;
}

function CyclePicker({ rows, t }: { rows: SupplierCycleRow[]; t: TFunction<'supplier'> }) {
  const available = rows.filter((item) => item.cycle.status === 'open' && !isReportLocked(item.report?.status)).sort((a, b) => Date.parse(a.cycle.dueDate) - Date.parse(b.cycle.dueDate));
  const allDone = rows.length > 0 && available.length === 0 && rows.every((item) => isReportLocked(item.report?.status) || item.cycle.status !== 'open');
  return <div className="supplier-wizard-page">
    <div className="supplier-wizard-head"><div><div className="eyebrow"><span className="pulse-dot" />{t('reportWizard')}</div><h1>{t('choosePeriodTitle')}</h1><p className="muted">{t('choosePeriodHint')}</p></div></div>
    {available.length === 0
      ? <section className="supplier-panel"><EmptyState icon={allDone ? CheckCircle2 : CalendarX2} title={allDone ? t('allSubmittedTitle') : t('noOpenCyclesTitle')} description={allDone ? t('allSubmittedDesc', { count: rows.length }) : t('noOpenCyclesHint')} action={<><Link className="primary-button" to="/supplier/history">{t('reportingHistory')}</Link><Link className="secondary-button" to="/supplier/dashboard">{t('backToDashboard')}</Link></>} />
        <div className="flow-box"><h3>{t('flowTitle')}</h3><ol className="flow-steps"><li>{t('flowStep1')}</li><li>{t('flowStep2')}</li><li>{t('flowStep3')}</li></ol><p className="flow-tip"><Info size={14} />{t('flowDemoTip')}</p></div></section>
      : <div className="cycle-pick-grid">{available.map((item) => { const days = getDaysUntil(item.cycle.dueDate); const to = item.report ? `/supplier/reports/${item.report.id}` : `/supplier/reports/new?assignmentId=${encodeURIComponent(item.assignment.id)}`; return <Link to={to} className="cycle-pick-card" key={item.assignment.id}>
        <span className="cycle-pick-icon"><Factory size={20} /></span>
        <div><strong>{item.facility.name}</strong><span>{item.facility.region}, {item.facility.country}</span></div>
        <div className="cycle-pick-meta"><span>{item.cycle.name}</span><span className={`dash-due-pill${days <= 7 ? ' urgent' : ''}`}>{days < 0 ? t('overdue') : t('dueIn', { count: days })}</span></div>
        <span className="cycle-pick-cta">{item.report ? t('continueReport') : t('startReport')}<ArrowRight size={15} /></span>
      </Link>; })}</div>}
  </div>;
}

function FieldError({ message, t }: { message?: string; t: TFunction<'supplier'> }) {
  const translated = errorMessage(message, t);
  return translated ? <small className="field-error">{translated}</small> : null;
}
