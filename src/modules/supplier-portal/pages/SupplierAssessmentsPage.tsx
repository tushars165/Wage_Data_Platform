import { useMemo } from 'react';
import { ArrowUpRight, BadgeCheck, Info, WalletCards } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { EmptyState } from '../../../shared/components/EmptyState';
import { MethodologyCharts } from '../../../shared/components/MethodologyCharts';
import { catalogueFor, pickText } from '../../../shared/measures';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useSession } from '../../../app/providers/SessionProvider';
import { getSupplierAssignments } from '../services/wage-report.service';
import { getAssessmentForRow, getAssessmentProblem, getSupplierAssessments } from '../services/assessment.service';
import '../i18n';
import '../supplier-portal.css';
import { newestFirst } from '../../../shared/utils/record-order';

function money(value: number, currency: string) {
  try { return new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: 0 }).format(value); }
  catch { return `${value.toLocaleString()} ${currency}`; }
}

export function SupplierAssessmentsPage() {
  const { t, i18n } = useTranslation('supplier');
  const { user } = useSession();
  const [params] = useSearchParams();
  const location = useLocation();
  const rows = useMemo(() => getSupplierAssignments(user), [user]);
  // Latest submission first, so the page opens on the newest result.
  const assessments = getSupplierAssessments(newestFirst(rows, (row) => ({ id: row.assignment.id, createdAt: row.report?.submittedAt ?? row.assignment.assignedAt })));
  const selected = assessments.find((item) => item.reportId === params.get('reportId')) ?? assessments[0];
  const selectedRow = rows.find((row) => row.report?.id === selected?.reportId);
  const details = selectedRow ? getAssessmentForRow(selectedRow) : undefined;
  const problems = rows.map((row) => ({ row, miss: getAssessmentProblem(row) })).filter((item) => item.miss);
  const chartData = details ? [{ name: t('grossWage'), value: details.grossWage }, { name: t('netWage'), value: details.netWage }, { name: t('livingWageBenchmark'), value: details.benchmark.monthlyLivingWage }] : [];
  return <div className="supplier-assessment-page">
    {location.state?.submissionSuccess && <div className="submission-success"><BadgeCheck size={18} /><div><strong>{t('submissionSuccessTitle')}</strong><span>{t('submissionSuccessText')}</span></div></div>}
    <div className="supplier-welcome"><div><div className="eyebrow"><span className="pulse-dot" />{t('assessment')}</div><h1>{t('assessmentResults')}</h1><p>{details ? `${details.facilityName} · ${details.period}` : t('assessmentIntro')}</p></div>{details && <Link className="text-link" to={`/supplier/reports/${details.reportId}`}>{t('viewSubmittedReport')}<ArrowUpRight size={15} /></Link>}</div>
    {problems.length > 0 && <section className="supplier-panel assessment-problem" role="status"><div className="supplier-panel-head"><div><h2>{t('noBenchmarkTitle')}</h2><p>{t('noBenchmarkIntro')}</p></div><Info size={17} /></div><ul>{problems.map(({ row, miss }) => <li key={row.assignment.id}><strong>{row.facility.name}</strong> ({row.facility.region ? `${row.facility.region}, ` : ''}{row.facility.country}), {row.cycle.name}: {t(`benchmarkMiss.${miss}`)}</li>)}</ul></section>}
    {!details ? <section className="supplier-panel"><EmptyState icon={WalletCards} title={t('noAssessmentTitle')} description={t('noAssessmentText')} action={<Link className="cycle-action-link" to="/supplier/history">{t('viewHistory')}</Link>} /></section> : <>
      <div className="assessment-disclaimer"><Info size={16} /><span>{t('illustrativeDisclosure')}</span></div>
      <div className="methodology-tag">{t('methodology.title', { ns: 'common' })}:{details.methodology ? <><b>{details.methodology.id} · {t('methodology.version', { ns: 'common', version: details.methodology.version })}</b>{details.methodology.illustrative && <span>{t('methodology.illustrativeTag', { ns: 'common' })}</span>}<span>{details.methodology.description ?? t(details.methodology.descriptionKey, { ns: 'common' })}</span></> : <span>{t('methodology.legacy', { ns: 'common' })}</span>}</div>
      <div className="assessment-kpi-grid"><article className="assessment-kpi"><span>{t('grossWage')}</span><strong>{money(details.grossWage, details.currency)}</strong></article><article className="assessment-kpi"><span>{t('netWage')}</span><strong>{money(details.netWage, details.currency)}</strong></article>{details.countedWage !== undefined && <article className="assessment-kpi"><span>{t('methodology.countedWage', { ns: 'common' })}</span><strong>{money(details.countedWage, details.currency)}</strong></article>}<article className="assessment-kpi"><span>{t('livingWageBenchmark')}</span><strong>{money(details.benchmark.monthlyLivingWage, details.currency)}</strong></article><article className="assessment-kpi"><span>{t('wageGap')}</span><strong className={details.gapAmount >= 0 ? 'positive-gap' : 'negative-gap'}>{money(details.gapAmount, details.currency)} <small>({details.gapPercent.toFixed(1)}%)</small></strong></article></div>
      <div className="assessment-detail-grid"><section className="supplier-panel assessment-chart-panel"><div className="supplier-panel-head"><div><h2>{t('wageComparison')}</h2><p>{t('illustrativeAmounts')}</p></div><span className={`supplier-status status-${details.status === 'below' ? 'returned' : details.status === 'near' ? 'draft' : 'submitted'}`}>{t(`assessmentStatus.${details.status}`)}</span></div><div className="assessment-chart"><ResponsiveContainer width="100%" height="100%"><BarChart data={chartData} margin={{ top: 16, right: 12, bottom: 4, left: 8 }}><CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} /><XAxis dataKey="name" tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }} axisLine={{ stroke: 'var(--border)' }} tickLine={false} /><YAxis tick={{ fill: 'var(--muted-foreground)', fontSize: 10 }} axisLine={false} tickLine={false} /><Tooltip formatter={(value) => money(Number(value), details.currency)} contentStyle={{ background: 'var(--popover)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', color: 'var(--foreground)' }} /><Bar dataKey="value" radius={[6, 6, 0, 0]} maxBarSize={64}>{['var(--primary)', 'var(--info)', 'var(--warning)'].map((color) => <Cell key={color} fill={color} />)}</Bar></BarChart></ResponsiveContainer></div></section>
        <section className="supplier-panel assessment-impact-panel"><div className="supplier-panel-head"><div><h2>{t('inKindImpact')}</h2><p>{t('sampleBenefitValue')}</p></div><WalletCards size={17} /></div><strong className="impact-value">{money(details.inKindValue, details.currency)}</strong><p>{t('inKindImpactHint')}</p>{details.result && <div className="benchmark-context"><span>{t('methodology.inKindCounted', { ns: 'common' })}</span><strong>{money(details.result.facility.inKindCounted, details.currency)}</strong><span>{t('methodology.inKindCap', { ns: 'common' })}</span><strong>{money(details.result.facility.inKindCap, details.currency)}</strong></div>}<div className="benchmark-context"><span>{t('benchmarkRegion')}</span><strong>{details.benchmark.region ? `${details.benchmark.region}, ${details.benchmark.country}` : `${details.benchmark.country} (${t('countryWide')})`}</strong><span>{t('benchmarkPeriod')}</span><strong>{details.benchmark.effectiveFrom} {t('periodTo')} {details.benchmark.effectiveTo ?? t('openEnded')}</strong><span>{t('benchmarkSource')}</span><strong>{details.benchmark.source}</strong>{details.matchLevel && <><span>{t('benchmarkMatch')}</span><strong>{t(details.matchLevel === 'region' ? 'matchRegion' : 'matchCountry')}</strong></>}</div></section></div>
      {details.result && <section className="supplier-panel"><div className="supplier-panel-head"><div><h2>{t('methodology.chartsTitle', { ns: 'common' })}</h2><p>{t('methodology.chartsHint', { ns: 'common' })}</p></div></div><MethodologyCharts result={details.result} scopeLabel={(id) => pickText(catalogueFor({ report: selectedRow?.report, cycle: selectedRow?.cycle }).categories.find((item) => item.id === id)?.label, i18n.language)} /></section>}
      {assessments.length > 1 && <section className="supplier-panel assessment-history-panel"><div className="supplier-panel-head"><div><h2>{t('otherAssessmentResults')}</h2><p>{t('assessmentIntro')}</p></div></div><div className="assessment-previous-list">{assessments.filter((item) => item.reportId !== details.reportId).map((item) => <Link to={`/supplier/assessments?reportId=${encodeURIComponent(item.reportId)}`} key={item.reportId}><span><strong>{item.facilityName}</strong><small>{item.period}</small></span><span>{money(item.gapAmount, item.currency)} ({item.gapPercent.toFixed(1)}%)<ArrowUpRight size={14} /></span></Link>)}</div></section>}
    </>}
  </div>;
}
