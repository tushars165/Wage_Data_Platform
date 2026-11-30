import { useMemo, useState } from 'react';
import { MethodologyCharts } from '../../../shared/components/MethodologyCharts';
import { LEGACY_METHODOLOGY, assessReport, getMethodology } from '../../../shared/methodology';
import { exportReportWorkbook } from '../services/excel-export.service';
import { OTHER_DOCUMENT, catalogueFor, documentLabel, documentTypes, getCatalogue, pickText } from '../../../shared/measures';
import '../../supplier-portal/i18n'; // registers the supplier texts that name the built-in document kinds
import { Activity, ArrowLeft, CalendarClock, CheckCircle2, ClipboardCheck, Clock3, Coins, Download, FileClock, FileSearch, FileText, RotateCcw, Scale, ShieldCheck, Users, WalletCards } from 'lucide-react';
import { QualityChecks } from '../../../shared/components/QualityChecks';
import { checkReportQuality, qualityContextFor } from '../../../shared/quality';
import { isAwaitingReview, reviewReport, type ReviewDecision } from '../../../shared/utils/report-status';
import { afterPendingSaves, getRecords as readRecords, refreshRecords, upsertRecord } from '../../../shared/services/records';
import { useRolePermissions } from '../../../shared/hooks/use-role-permissions';
import '../../../shared/components/workflow.css';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useSession } from '../../../app/providers/SessionProvider';
import { ActivityTimeline } from '../../../shared/components/ActivityTimeline';
import { DocumentPreviewTile } from '../../../shared/components/DocumentPreview';
import { getRecords } from '../../../shared/services/records';
import { getAdminScope, getContactDetails } from '../services/admin-data.service';
import { AdminEmptyState } from '../components/AdminPrimitives';
import { formatPhone } from '../../../shared/utils/phone';
import '../i18n';
import '../admin-portal.css';

const HOUR_KINDS = ['regular-hours', 'overtime-hours'];
const WAGE_KINDS = ['base', 'gross', 'deductions', 'net'];
const ALLOWANCE_KINDS = ['housing-allowance', 'transport-allowance', 'other-allowance', 'bonuses'];
const BENEFIT_KINDS = ['food-benefit', 'accommodation-benefit', 'other-benefit'];

function money(value: number, currency: string, digits = 0) {
  try { return new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: digits }).format(value); } catch { return `${value.toLocaleString()} ${currency}`; }
}
const day = (value: string) => new Date(value.length === 10 ? `${value}T00:00:00` : value).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

export function AdminReportDetailPage() {
  const { t, i18n } = useTranslation('admin');
  const { id } = useParams();
  const { user } = useSession();
  const [exportError, setExportError] = useState(false);
  const permissions = useRolePermissions(user?.role);
  const scope = useMemo(() => getAdminScope(user), [user]);
  const report = getRecords('wageReports').find((item) => item.id === id);
  const facility = report ? scope.facilities.find((item) => item.id === report.facilityId) : undefined;
  const supplier = report ? scope.suppliers.find((item) => item.id === report.supplierId) : undefined;
  const cycle = report ? scope.cycles.find((item) => item.id === report.cycleId) : undefined;

  if (!report || !facility || !supplier || !cycle) {
    return <div className="admin-page"><header className="admin-page-header"><div><h1>{t('reportDetail.notFound')}</h1><p>{t('reportDetail.notFoundDesc')}</p></div><div className="admin-header-actions"><Link className="admin-secondary-button" to="/admin/reports"><ArrowLeft size={15} />{t('reportDetail.back')}</Link></div></header>
      <section className="admin-card"><AdminEmptyState icon={FileSearch} text={t('reportDetail.notFound')} description={t('reportDetail.notFoundDesc')} action={<Link className="admin-primary-button" to="/admin/reports">{t('reportDetail.back')}</Link>} /></section></div>;
  }

  const assignment = getRecords('reportingAssignments').find((item) => item.id === report.assignmentId);
  const partner = getRecords('partners').find((item) => item.id === supplier.partnerId);
  const assessment = getRecords('wageAssessments').find((item) => item.reportId === report.id);
  const benchmark = assessment ? getRecords('regionalBenchmarks').find((item) => item.id === assessment.benchmarkId) : undefined;
  // Re-run the methodology version the assessment was made with, so charts match the saved result.
  const methodology = assessment ? (assessment.methodologyVersion ? getMethodology(assessment.methodologyId, assessment.methodologyVersion) : LEGACY_METHODOLOGY) : undefined;
  const methodologyResult = methodology && assessment && report.measureValues ? assessReport(methodology, report, assessment.benchmarkAmount ?? benchmark?.monthlyLivingWage ?? 0, assessment.benchmarkCurrency ?? benchmark?.currency ?? 'USD') : undefined;
  const documents = getRecords('supportingDocuments').filter((item) => item.reportId === report.id).sort((a, b) => b.addedAt.localeCompare(a.addedAt));
  const users = getRecords('users');
  const currency = report.wageComponents.find((item) => !HOUR_KINDS.includes(item.kind))?.currency ?? benchmark?.currency ?? getRecords('regionalBenchmarks').find((item) => item.country === facility.country)?.currency ?? 'USD';
  const amountOf = (kind: string) => report.wageComponents.find((item) => item.kind === kind)?.amount;
  const known = new Set([...HOUR_KINDS, ...WAGE_KINDS, ...ALLOWANCE_KINDS, ...BENEFIT_KINDS]);
  const otherComponents = report.wageComponents.filter((item) => !known.has(item.kind));
  const totalHeadcount = report.workerCategories.reduce((sum, item) => sum + item.headcount, 0);
  const contact = getContactDetails('suppliers', supplier.id);
  const dueDays = Math.ceil((new Date(`${cycle.dueDate}T00:00:00`).getTime() - new Date().setHours(0, 0, 0, 0)) / 86_400_000);
  const activities = getRecords('activityLogs').filter((item) => item.entityId === report.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const label = (kind: string) => t(`reportDetail.kinds.${kind}`, { defaultValue: kind });
  // Document kinds come from the template the report was filled in under.
  const docCatalogue = catalogueFor({ report, cycle });
  const supplierT = i18n.getFixedT(i18n.language, 'supplier');
  const docLabelFor = (kind: string) => documentLabel(kind, docCatalogue, i18n.language, supplierT as never);
  const requiredKinds = documentTypes(docCatalogue).filter((kind) => kind.required);
  const missingKinds = requiredKinds.filter((kind) => !documents.some((item) => item.category === kind.id));
  const labels = { open: t('reportDetail.open'), download: t('reportDetail.download'), unavailable: t('reportDetail.previewUnavailable'), sampleRecord: t('reportDetail.sampleRecord'), close: t('reportDetail.closePreview') };

  const rows = (kinds: string[], strong: string[] = []) => kinds.flatMap((kind) => { const value = amountOf(kind); return value === undefined ? [] : [{ kind, value, strong: strong.includes(kind) }]; });
  const wageRows = rows(WAGE_KINDS, ['net']);
  const allowanceRows = rows(ALLOWANCE_KINDS);
  const benefitRows = rows(BENEFIT_KINDS);
  const regularHours = amountOf('regular-hours'); const overtimeHours = amountOf('overtime-hours');
  const hasHours = regularHours !== undefined || overtimeHours !== undefined;
  const netValue = amountOf('net'); const grossValue = amountOf('gross');
  const statusTone = report.status === 'approved' ? 'green' : report.status === 'submitted' ? 'cyan' : report.status === 'returned' ? 'rose' : report.status === 'pending' ? 'amber' : 'blue';
  const qualityIssues = report.workerCategories.length || report.wageComponents.length ? checkReportQuality(report, qualityContextFor(report)) : [];
  const AmountList = ({ items }: { items: Array<{ kind: string; value: number; strong: boolean }> }) => <div className="amount-list">{items.map((item) => <div key={item.kind} className={item.strong ? 'strong' : ''}><span>{label(item.kind)}</span><strong>{money(item.value, currency, 2)}</strong></div>)}</div>;

  return <div className="admin-page report-detail-page">
    <header className="admin-page-header"><div><h1>{facility.name}</h1><p>{supplier.name} · {cycle.name} · {report.id}</p></div><div className="admin-header-actions"><span className={`admin-status ${report.status}`}>{t(`statuses.${report.status}`)}</span>{report.measureValues && <button type="button" className="admin-secondary-button" onClick={() => { setExportError(false); exportReportWorkbook(report, facility, cycle, assessment?.benchmarkCurrency ?? benchmark?.currency ?? currency, t, methodologyResult).catch(() => setExportError(true)); }}><Download size={15} />{t('excel.exportReport')}</button>}<Link className="admin-secondary-button" to="/admin/reports"><ArrowLeft size={15} />{t('reportDetail.back')}</Link></div></header>
    {exportError && <p className="admin-form-error" role="alert">{t('excel.exportFailed')}</p>}

    <div className="admin-kpi-grid report-detail-kpis">
      <article className={`admin-kpi-card tone-${statusTone}`}><span className={`admin-kpi-icon ${statusTone}`}>{report.status === 'approved' || report.status === 'submitted' ? <CheckCircle2 size={22} /> : <FileClock size={22} />}</span><span className="kpi-label">{t('status')}</span><strong className="kpi-text">{t(`statuses.${report.status}`)}</strong><div className="kpi-foot"><small>{t('updated')}: {day(report.updatedAt)}</small></div></article>
      <article className="admin-kpi-card tone-violet"><span className="admin-kpi-icon violet"><CalendarClock size={22} /></span><span className="kpi-label">{t('reportDetail.submitted')}</span><strong className="kpi-text">{report.submittedAt ? day(report.submittedAt) : t('reportDetail.notSubmitted')}</strong><div className="kpi-foot"><small>{t('dueDate')}: {day(cycle.dueDate)}</small></div></article>
      <article className="admin-kpi-card tone-cyan"><span className="admin-kpi-icon cyan"><Users size={22} /></span><span className="kpi-label">{t('reportDetail.headcount')}</span><strong>{totalHeadcount.toLocaleString()}</strong><div className="kpi-foot"><small>{t('reportDetail.categories', { count: report.workerCategories.length })}</small></div></article>
      <article className="admin-kpi-card tone-amber"><span className="admin-kpi-icon amber"><WalletCards size={22} /></span><span className="kpi-label">{t('reportDetail.netWage')}</span><strong className="kpi-text">{netValue !== undefined ? money(netValue, currency) : '—'}</strong><div className="kpi-foot"><small>{grossValue !== undefined ? `${t('reportDetail.gross')}: ${money(grossValue, currency)}` : t('reportDetail.noWageYet')}</small></div></article>
      <article className="admin-kpi-card tone-blue"><span className="admin-kpi-icon blue"><Scale size={22} /></span><span className="kpi-label">{t('assessment')}</span><strong className="kpi-text">{assessment ? t(`assessmentStates.${assessment.status}`) : '—'}</strong><div className="kpi-foot"><small>{assessment ? `${assessment.gapPercent > 0 ? '+' : ''}${assessment.gapPercent}% ${t('reportDetail.vsBenchmark')}` : t('reportDetail.noAssessmentYet')}</small></div></article>
    </div>

    <div className="report-detail-grid">
      <div className="report-detail-main">
        <section className="admin-card"><div className="admin-card-heading"><div><h2>{t('reportDetail.workforce')}</h2><p>{t('reportDetail.workforceHint')}</p></div><Users size={18} /></div>
          {report.workerCategories.length ? <div className="workforce-list">{report.workerCategories.map((worker) => { const share = totalHeadcount ? Math.round((worker.headcount / totalHeadcount) * 100) : 0; return <div className="workforce-row" key={worker.id}><div><strong>{t(`reportDetail.workerTypes.${worker.name}`, { defaultValue: worker.name })}</strong><span>{t('reportDetail.share', { percent: share })}</span></div><div className="workforce-bar"><i style={{ width: `${Math.max(share, 3)}%` }} /></div><b>{worker.headcount.toLocaleString()}</b></div>; })}</div> : <AdminEmptyState variant="compact" icon={Users} text={t('noWorkers')} description={t('noWorkersDesc')} />}
        </section>

        <section className="admin-card"><div className="admin-card-heading"><div><h2>{t('reportDetail.hours')}</h2><p>{t('reportDetail.hoursHint')}</p></div><Clock3 size={18} /></div>
          {hasHours ? <div className="hours-tiles"><div><span>{label('regular-hours')}</span><strong>{(regularHours ?? 0).toLocaleString()}<small>{t('reportDetail.hoursUnit')}</small></strong></div><div><span>{label('overtime-hours')}</span><strong>{(overtimeHours ?? 0).toLocaleString()}<small>{t('reportDetail.hoursUnit')}</small></strong></div><div className="total"><span>{t('reportDetail.totalHours')}</span><strong>{((regularHours ?? 0) + (overtimeHours ?? 0)).toLocaleString()}<small>{t('reportDetail.hoursUnit')}</small></strong></div></div> : <AdminEmptyState variant="compact" icon={Clock3} text={t('reportDetail.noHours')} description={t('reportDetail.noHoursDesc')} />}
        </section>

        <section className="admin-card"><div className="admin-card-heading"><div><h2>{t('reportDetail.wages')}</h2><p>{currency} · {t('sampleDisclosure')}</p></div><Coins size={18} /></div>
          {wageRows.length || allowanceRows.length || benefitRows.length || otherComponents.length ? <div className="amount-groups">
            {wageRows.length > 0 && <div><h3>{t('reportDetail.wageGroup')}</h3><AmountList items={wageRows} /></div>}
            {allowanceRows.length > 0 && <div><h3>{t('reportDetail.allowanceGroup')}</h3><AmountList items={allowanceRows} /></div>}
            {benefitRows.length > 0 && <div><h3>{t('reportDetail.benefitGroup')}</h3><AmountList items={benefitRows} /></div>}
            {otherComponents.length > 0 && <div><h3>{t('reportDetail.otherGroup')}</h3><AmountList items={otherComponents.map((item) => ({ kind: item.kind, value: item.amount, strong: false }))} /></div>}
          </div> : <AdminEmptyState variant="compact" icon={Coins} text={t('noWageComponents')} description={t('noWageComponentsDesc')} />}
        </section>
      </div>

      <aside className="report-detail-side">
        <ReviewCard reportId={report.id} canReview={permissions.includes('review-reports')} reviewerName={(id) => users.find((candidate) => candidate.id === id)?.name ?? id} />
        {(report.workerCategories.length > 0 || report.wageComponents.length > 0) && <section className="admin-card"><div className="admin-card-heading"><div><h2>{t('review.qualityTitle')}</h2><p>{t('review.qualityHint')}</p></div><ClipboardCheck size={18} /></div><div className="review-body"><QualityChecks issues={qualityIssues} /></div></section>}
        <section className="admin-card"><div className="admin-card-heading"><div><h2>{t('reportDetail.info')}</h2><p>{t('reportDetail.infoHint')}</p></div><FileText size={18} /></div>
          <dl className="kv-list">
            <div><dt>{t('report')}</dt><dd>{report.id}</dd></div>
            {assignment && <div><dt>{t('reportDetail.assignment')}</dt><dd>{assignment.id}</dd></div>}
            <div><dt>{t('supplier')}</dt><dd>{supplier.name}<small>{supplier.id} · {supplier.country}</small></dd></div>
            {partner && <div><dt>{t('partner')}</dt><dd>{partner.name}</dd></div>}
            <div><dt>{t('operatingModelLabel')}</dt><dd>{t(supplier.operatingModel === 'partner-managed' ? 'partnerManaged' : 'organizationManaged')}</dd></div>
            <div><dt>{t('facility')}</dt><dd>{facility.name}<small>{facility.id} · {facility.region}, {facility.country}</small></dd></div>
            {facility.address && <div><dt>{t('address')}</dt><dd>{facility.address}</dd></div>}
            <div><dt>{t('periodLabel')}</dt><dd>{cycle.name}<small>{cycle.period} {cycle.year} · {cycle.id}</small></dd></div>
            <div><dt>{t('reportDetail.cycleDates')}</dt><dd>{day(cycle.startDate)} – {day(cycle.dueDate)}<small>{cycle.status === 'open' ? (dueDays >= 0 ? t('reportDetail.dueIn', { count: dueDays }) : t('reportDetail.overdue')) : t('closed')}</small></dd></div>
            {(contact.contactName || contact.email || contact.phone) && <div><dt>{t('reportDetail.contact')}</dt><dd>{contact.contactName}{contact.email && <small>{contact.email}</small>}{contact.phone && <small>{formatPhone(contact.phone)}</small>}</dd></div>}
          </dl>
        </section>

        <section className="admin-card"><div className="admin-card-heading"><div><h2>{t('reportDetail.assessmentCard')}</h2><p>{t('sampleDisclosure')}</p></div><Scale size={18} /></div>
          {assessment ? <div className="assessment-detail"><div className="assessment-detail-head"><span className={`snapshot-pill ${assessment.status}`}>{t(`assessmentStates.${assessment.status}`)}</span><b className={assessment.gapPercent >= 0 ? 'positive-gap' : 'negative-gap'}>{assessment.gapPercent > 0 ? '+' : ''}{assessment.gapPercent}%</b></div>
            <div className="amount-list"><div><span>{t('reportDetail.gross')}</span><strong>{money(assessment.grossWage, benchmark?.currency ?? currency)}</strong></div><div><span>{t('reportDetail.netWage')}</span><strong>{money(assessment.netWage, benchmark?.currency ?? currency)}</strong></div>{benchmark && <div><span>{t('benchmark')} ({benchmark.region || t('bench.countryWide')})</span><strong>{money(benchmark.monthlyLivingWage, benchmark.currency)}</strong></div>}{benchmark && <div><span>{t('bench.effective')}</span><strong>{benchmark.effectiveFrom} {t('bench.periodTo')} {benchmark.effectiveTo ?? t('bench.openEnded')}</strong></div>}<div className="strong"><span>{t('wageGap')}</span><strong>{money(assessment.gapAmount, benchmark?.currency ?? currency)}</strong></div></div></div>
            : <AdminEmptyState variant="compact" icon={Scale} text={t('noAssessment')} description={t('noAssessmentDesc')} />}
        </section>

        <section className="admin-card"><div className="admin-card-heading"><div><h2>{t('reportDetail.activity')}</h2><p>{t('sampleDisclosure')}</p></div><Activity size={18} /></div>
          {activities.length ? <ActivityTimeline items={activities.map((item) => ({ id: item.id, action: item.action, title: t(`activityActions.${item.action}`, { defaultValue: t('activityActions.other') }), description: item.summary, by: t('activityBy', { name: users.find((candidate) => candidate.id === item.actorId)?.name ?? item.actorId }), date: day(item.createdAt) }))} /> : <AdminEmptyState variant="compact" icon={Activity} text={t('noActivity')} description={t('reportDetail.noActivityDesc')} />}
        </section>
      </aside>
    </div>

    {methodologyResult && methodology && <section className="admin-card"><div className="admin-card-heading"><div><h2>{t('methodology.chartsTitle', { ns: 'common' })}</h2><p>{t('methodology.title', { ns: 'common' })}: {methodology.id} · {t('methodology.version', { ns: 'common', version: methodology.version })} · {methodology.description ?? t(methodology.descriptionKey, { ns: 'common' })}</p></div><Scale size={18} /></div><MethodologyCharts result={methodologyResult} scopeLabel={(id) => pickText(getCatalogue(report.catalogueVersion).categories.find((item) => item.id === id)?.label, i18n.language)} /></section>}

    <section className="admin-card"><div className="admin-card-heading"><div><h2>{t('supportingDocuments')}</h2><p>{t('reportDetail.documentsHint')}</p></div><span className="count-pill">{documents.length}</span></div>
      <p className={`doc-required-note ${missingKinds.length ? 'missing' : 'ok'}`} hidden={requiredKinds.length === 0}><strong>{t('docsRequiredTitle')}:</strong> {missingKinds.length ? t('docsMissingList', { list: missingKinds.map((kind) => docLabelFor(kind.id)).join(', ') }) : t('docsAllIn')}</p>
      {documents.length ? <div className="doc-grid">{documents.map((document) => <DocumentPreviewTile key={document.id} document={document} labels={labels} dateLabel={day(document.addedAt)} categoryLabel={document.category === OTHER_DOCUMENT || documentTypes(docCatalogue).some((kind) => kind.id === document.category) ? docLabelFor(document.category) : undefined} />)}</div> : <AdminEmptyState variant="compact" icon={FileText} text={t('noDocuments')} description={t('noDocumentsDesc')} />}
    </section>
  </div>;
}

/** Approve or return a submitted report (M8). The server allows only the review fields to change. */
function ReviewCard({ reportId, canReview, reviewerName }: { reportId: string; canReview: boolean; reviewerName: (id: string) => string }) {
  const { t } = useTranslation('admin');
  const { user } = useSession();
  const [comment, setComment] = useState('');
  const [error, setError] = useState('');
  const report = readRecords('wageReports').find((item) => item.id === reportId);
  if (!report || !user) return null;
  const waiting = isAwaitingReview(report.status);
  const reviewedOn = report.reviewedAt ? new Date(report.reviewedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '';

  const decide = (decision: ReviewDecision) => {
    if (decision === 'returned' && !comment.trim()) { setError(t('review.commentRequired')); return; }
    const reviewed = reviewReport(report, decision, user.id, comment);
    if (!upsertRecord('wageReports', reviewed)) { setError(t('review.saveFailed')); return; }
    // The server records the decision in the activity log; reload once the save is through, to show it.
    void afterPendingSaves().then(refreshRecords).catch(() => undefined);
    setComment(''); setError('');
  };

  return <section className="admin-card review-card"><div className="admin-card-heading"><div><h2>{t('review.title')}</h2><p>{waiting ? t('review.hintWaiting') : report.reviewedAt ? t('review.hintDone') : t('review.hintNotReady')}</p></div><ShieldCheck size={18} /></div><div className="review-body">
    {report.reviewedAt && (report.status === 'approved' || report.status === 'returned' || report.reviewComment) && <div className="review-last">
      <strong>{t(report.status === 'approved' ? 'reportReview.approvedBy' : 'reportReview.returnedBy', { ns: 'common', name: reviewerName(report.reviewedBy ?? ''), date: reviewedOn })}</strong>
      {report.reviewComment && <small>“{report.reviewComment}”</small>}
    </div>}
    {waiting && (canReview ? <>
      <label className="sr-only" htmlFor={`review-comment-${report.id}`}>{t('review.comment')}</label>
      <textarea id={`review-comment-${report.id}`} value={comment} maxLength={2000} placeholder={t('review.commentPlaceholder')} onChange={(event) => { setComment(event.target.value); setError(''); }} />
      {error && <p className="review-error" role="alert">{error}</p>}
      <div className="review-actions"><button type="button" className="admin-primary-button" onClick={() => decide('approved')}><CheckCircle2 size={15} />{t('review.approve')}</button><button type="button" className="admin-secondary-button" onClick={() => decide('returned')}><RotateCcw size={15} />{t('review.return')}</button></div>
    </> : <p className="review-error">{t('review.noPermission')}</p>)}
  </div></section>;
}
