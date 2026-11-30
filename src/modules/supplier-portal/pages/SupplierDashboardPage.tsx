import { isReportLocked } from '../../../shared/utils/report-status';
import { useMemo } from 'react';
import type { TFunction } from 'i18next';
import { ArrowRight, ArrowUpRight, CalendarClock, CheckCircle2, ClipboardList, FilePenLine, Factory, FileWarning, Sparkles, WalletCards, Activity } from 'lucide-react';
import { EmptyState } from '../../../shared/components/EmptyState';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { useSession } from '../../../app/providers/SessionProvider';
import { getDaysUntil, getFacilityProgress, getReportAction, getSupplierDashboardData } from '../services/supplier-dashboard.service';
import { getSupplierAssessments } from '../services/assessment.service';
import { ReportingCycleList } from '../components/ReportingCycleList';
import { ActivityTimeline } from '../../../shared/components/ActivityTimeline';
import { getRecords } from '../../../shared/services/records';
import '../supplier-portal.css';
import '../i18n';

function activityLabel(action: string, t: TFunction<'supplier'>): string {
  if (action.includes('submitted')) return t('activitySubmitted');
  if (action.includes('cycle-assigned')) return t('activityCycleAssigned');
  if (action.includes('created') || action.includes('started')) return t('activityStarted');
  return t('activityUpdated');
}
const actionKeys = { start: 'startReport', continue: 'continueReport', view: 'viewReport', review: 'reviewReport', closed: 'viewReport' } as const;

export function SupplierDashboardPage() {
  const { t } = useTranslation('supplier');
  const { user } = useSession();
  const data = useMemo(() => getSupplierDashboardData(user), [user]);
  const open = data.rows.filter((row) => row.cycle.status === 'open' && !isReportLocked(row.report?.status)).sort((a, b) => Date.parse(a.cycle.dueDate) - Date.parse(b.cycle.dueDate));
  const upcoming = open.slice(0, 3);
  const next = open[0];
  const nextDays = next ? getDaysUntil(next.cycle.dueDate) : 0;
  const nextAction = next ? getReportAction(next.report) : 'start';
  const nextTo = next ? (next.report ? `/supplier/reports/${next.report.id}` : `/supplier/reports/new?assignmentId=${encodeURIComponent(next.assignment.id)}`) : '/supplier/reports';
  const notStarted = data.rows.filter((row) => !row.report).length;
  const progress = useMemo(() => getFacilityProgress(data.rows), [data.rows]);
  const assessments = useMemo(() => getSupplierAssessments(data.rows), [data.rows]);
  const latest = assessments[0];
  const ring = 2 * Math.PI * 54;
  const firstName = user?.name.split(' ')[0];
  const kpis = [
    { label: t('assignedCyclesLabel'), value: data.rows.length, icon: ClipboardList, tone: 'blue', sub: t('submittedOfTotal', { done: data.submittedCount, total: data.rows.length }), pct: data.completionPercent },
    { label: t('draftReports'), value: data.draftCount, icon: FilePenLine, tone: 'violet', sub: t('countOfTotal', { done: data.draftCount, total: data.rows.length }), pct: data.rows.length ? Math.round((data.draftCount / data.rows.length) * 100) : 0 },
    { label: t('submittedReports'), value: data.submittedCount, icon: CheckCircle2, tone: 'green', sub: t('submittedOfTotal', { done: data.submittedCount, total: data.rows.length }), pct: data.completionPercent },
    { label: t('awaitingAction'), value: data.awaitingActionCount, icon: FileWarning, tone: 'rose', sub: t('countOfTotal', { done: data.awaitingActionCount, total: data.rows.length }), pct: data.rows.length ? Math.round((data.awaitingActionCount / data.rows.length) * 100) : 0 },
  ];
  const breakdown = [
    { key: 'submitted', label: t('submittedReports'), value: data.submittedCount, color: 'var(--success)' },
    { key: 'draft', label: t('draftReports'), value: data.draftCount, color: 'var(--primary)' },
    { key: 'attention', label: t('awaitingAction'), value: data.awaitingActionCount, color: 'var(--danger)' },
    { key: 'none', label: t('notStartedLabel'), value: notStarted, color: 'var(--warning)' },
  ];
  const visibleBreakdown = breakdown.filter((item) => item.value > 0);
  const money = (value: number, currency: string) => { try { return new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: 0 }).format(value); } catch { return `${value.toLocaleString()} ${currency}`; } };

  return <div className="supplier-dashboard">
    <section className="dash-hero">
      <div className="dash-hero-copy">
        <span className="dash-hero-chip"><Sparkles size={14} />{data.supplier?.name ?? user?.name}</span>
        <h1>{t('welcomeBack')}, {firstName}</h1>
        <p>{t('dashboardIntro')}</p>
        <div className="dash-hero-actions">
          <Link to={nextTo} className="dash-hero-btn primary">{t(actionKeys[nextAction])}<ArrowRight size={16} /></Link>
          <Link to="/supplier/history" className="dash-hero-btn">{t('reportingHistory')}</Link>
        </div>
      </div>
      {next ? <div className="dash-hero-next"><span className="dash-hero-next-label"><CalendarClock size={14} />{t('nextUp')}</span><strong>{next.facility.name}</strong><span>{next.cycle.period} · {next.cycle.year}</span><span className={`dash-due${nextDays <= 7 ? ' urgent' : ''}`}>{nextDays < 0 ? t('overdue') : t('dueIn', { count: nextDays })}</span></div> : <div className="dash-hero-next calm"><CheckCircle2 size={22} /><strong>{t('nextUpNone')}</strong></div>}
      <div className="dash-hero-stats">
        <div className="dash-ring" role="img" aria-label={`${t('completion')} ${data.completionPercent}%`}>
          <svg viewBox="0 0 128 128"><circle cx="64" cy="64" r="54" className="dash-ring-track" /><circle cx="64" cy="64" r="54" className="dash-ring-value" strokeDasharray={ring} strokeDashoffset={ring - (ring * data.completionPercent) / 100} /></svg>
          <div><strong>{data.completionPercent}%</strong><span>{t('completeLabel')}</span></div>
        </div>
        <div className="dash-hero-meta"><span>{t('submittedReports')}</span><strong>{data.submittedCount} / {data.rows.length}</strong><small>{t('assignedCyclesLabel')}</small></div>
      </div>
    </section>

    <div className="admin-kpi-grid">{kpis.map(({ label, value, icon: Icon, tone, sub, pct }) => <article className={`admin-kpi-card tone-${tone}`} key={label}>
      <span className={`admin-kpi-icon ${tone}`}><Icon size={22} /></span><span className="kpi-label">{label}</span><strong>{value}</strong>
      <div className="kpi-foot"><small>{sub}</small><b>{pct}%</b></div><div className="kpi-bar"><i style={{ width: `${pct}%` }} /></div>
    </article>)}</div>

    <div className="supplier-dashboard-grid"><div className="supplier-main-column"><ReportingCycleList rows={data.rows} /></div><aside className="supplier-side-column">
      <section className="supplier-panel deadline-panel"><div className="supplier-panel-head"><div><h2>{t('upcomingDeadlines')}</h2><p>{t('assignedCycles')}</p></div><CalendarClock size={18} /></div>{upcoming.length === 0 ? <EmptyState variant="compact" icon={CheckCircle2} title={t('noUpcomingTitle')} description={t('noUpcomingDesc')} /> : <div className="deadline-list">{upcoming.map((row) => { const days = getDaysUntil(row.cycle.dueDate); return <div className="deadline-item" key={row.assignment.id}><span className={`deadline-marker${days <= 7 ? ' close' : ''}`} /><div><strong>{row.facility.name}</strong><span>{row.cycle.period} · {row.cycle.year}</span></div><small className={days < 0 ? 'overdue' : ''}>{days < 0 ? t('overdue') : t('dueIn', { count: days })}</small></div>; })}</div>}</section>
      <section className="supplier-panel snapshot-panel"><div className="supplier-panel-head"><div><h2>{t('assessmentSnapshot')}</h2><p>{t('illustrativeAmounts')}</p></div><WalletCards size={18} /></div>{!latest ? <EmptyState variant="compact" icon={WalletCards} title={t('noAssessmentTitle')} description={t('assessmentSnapshotEmpty')} action={<Link className="cycle-action-link" to="/supplier/reports">{t('viewAssignedCycles')}<ArrowUpRight size={15} /></Link>} /> : <div className="snapshot-body">
        <div className="snapshot-head"><div><strong>{latest.facilityName}</strong><span>{latest.period}</span></div><span className={`snapshot-pill ${latest.status}`}>{t(`assessmentStatus.${latest.status}`)}</span></div>
        <div className="snapshot-gap"><b className={latest.gapPercent >= 0 ? 'positive-gap' : 'negative-gap'}>{latest.gapPercent >= 0 ? '+' : ''}{latest.gapPercent.toFixed(1)}%</b><span>{t('versusBenchmark')}</span></div>
        <div className="snapshot-bars"><div><span>{t('netWage')}</span><div className="progress-track"><span style={{ width: `${Math.min(100, (latest.netWage / Math.max(latest.netWage, latest.benchmark.monthlyLivingWage)) * 100)}%` }} /></div><strong>{money(latest.netWage, latest.currency)}</strong></div><div><span>{t('livingWageBenchmark')}</span><div className="progress-track bench"><span style={{ width: `${Math.min(100, (latest.benchmark.monthlyLivingWage / Math.max(latest.netWage, latest.benchmark.monthlyLivingWage)) * 100)}%` }} /></div><strong>{money(latest.benchmark.monthlyLivingWage, latest.currency)}</strong></div></div>
        <Link className="text-link" to={`/supplier/assessments?reportId=${encodeURIComponent(latest.reportId)}`}>{t('viewAssessment')} <ArrowUpRight size={14} /></Link>
      </div>}</section>
    </aside></div>

    <div className="supplier-insight-grid">
      <section className="supplier-panel"><div className="supplier-panel-head"><div><h2>{t('statusBreakdown')}</h2><p>{t('statusBreakdownHint')}</p></div><ClipboardList size={18} /></div>
        {data.rows.length === 0 ? <EmptyState variant="compact" icon={ClipboardList} title={t('noBreakdownTitle')} description={t('noBreakdownDesc')} /> : <div className="assessment-donut-wrap">
          <div className="assessment-donut"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={visibleBreakdown} dataKey="value" nameKey="label" innerRadius="66%" outerRadius="92%" paddingAngle={visibleBreakdown.length > 1 ? 4 : 0} stroke="var(--card)" strokeWidth={2} startAngle={90} endAngle={-270}>{visibleBreakdown.map((item) => <Cell key={item.key} fill={item.color} />)}</Pie><Tooltip /></PieChart></ResponsiveContainer><div className="assessment-donut-center"><strong>{data.rows.length}</strong><span>{t('totalLabel')}</span></div></div>
          <div className="assessment-status-list">{breakdown.map((item) => <div key={item.key}><span className="assessment-dot" style={{ background: item.color }} />{item.label}<strong>{item.value}</strong></div>)}</div>
        </div>}
      </section>
      <section className="supplier-panel"><div className="supplier-panel-head"><div><h2>{t('facilityProgress')}</h2><p>{t('facilityProgressHint')}</p></div><Factory size={18} /></div>
        {progress.length === 0 ? <EmptyState variant="compact" icon={Factory} title={t('noFacilityProgressTitle')} description={t('noFacilityProgressDesc')} /> : <div className="facility-progress-list">{progress.map((item) => <div className="facility-progress-row" key={item.facilityId}><div><strong>{item.name}</strong><span>{item.location}</span></div><div className="facility-progress-meter"><div className="progress-track"><span style={{ width: `${item.percent}%` }} /></div><small>{item.submitted}/{item.total} · {item.percent}%</small></div></div>)}</div>}
      </section>
      <section className="supplier-panel activity-panel"><div className="supplier-panel-head"><div><h2>{t('recentActivity')}</h2><p>{t('assignedCycles')}</p></div><ArrowUpRight size={17} /></div>{data.activities.length === 0 ? <EmptyState variant="compact" icon={Activity} title={t('noActivity')} description={t('noActivityDesc')} /> : <ActivityTimeline items={data.activities.map(({ activity, facilityName }) => { const actor = getRecords('users').find((candidate) => candidate.id === activity.actorId); return { id: activity.id, action: activity.action, title: activityLabel(activity.action, t), description: facilityName || activity.summary, by: actor ? t('activityBy', { name: actor.name }) : undefined, date: new Date(activity.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) }; })} />}</section>
    </div>
  </div>;
}
