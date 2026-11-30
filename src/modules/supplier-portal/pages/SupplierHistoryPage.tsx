import { isReportLocked } from '../../../shared/utils/report-status';
import { useMemo } from 'react';
import { ArrowUpRight, FileClock } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '../../../shared/components/EmptyState';
import { SortableTh } from '../../../shared/components/SortableTh';
import { useSortable } from '../../../shared/hooks/use-sortable';
import { useSession } from '../../../app/providers/SessionProvider';
import { getSupplierAssignments } from '../services/wage-report.service';
import { getSupplierAssessments } from '../services/assessment.service';
import '../i18n';
import '../supplier-portal.css';
import { newestFirst } from '../../../shared/utils/record-order';

export function SupplierHistoryPage() {
  const { t } = useTranslation('supplier');
  const { user } = useSession();
  // Latest report activity first (not-started rows by when they were assigned) until a column is sorted.
  const rows = useMemo(() => newestFirst(getSupplierAssignments(user), (row) => ({ id: row.assignment.id, createdAt: row.report?.updatedAt ?? row.assignment.assignedAt })), [user]);
  const assessments = getSupplierAssessments(rows);
  const assessmentByReport = new Map(assessments.map((item) => [item.reportId, item]));
  const { sorted, sort, toggle } = useSortable(rows, {
    period: (row) => `${row.cycle.year}-${row.cycle.name}`,
    facility: (row) => row.facility.name,
    status: (row) => row.report?.status ?? 'not-started',
    submitted: (row) => row.report?.submittedAt,
    assessment: (row) => (row.report ? assessmentByReport.get(row.report.id)?.gapPercent : undefined),
  });

  return <div className="supplier-history-page"><div className="supplier-welcome"><div><div className="eyebrow"><span className="pulse-dot" />{t('reportingHistory')}</div><h1>{t('reportingHistory')}</h1><p>{t('historyIntro')}</p></div></div>
    <section className="supplier-panel history-table-panel"><div className="supplier-panel-head"><div><h2>{t('reportHistory')}</h2><p>{t('historyIntro')}</p></div><span className="supplier-count">{rows.length}</span></div>{rows.length === 0 ? <EmptyState icon={FileClock} title={t('noHistoryTitle')} description={t('noHistoryText')} action={<Link className="cycle-action-link" to="/supplier/reports">{t('viewAssignedCycles')}<ArrowUpRight size={15} /></Link>} /> : <div className="history-table-wrap"><table className="cycle-table"><thead><tr><SortableTh label={t('reportingPeriod')} sortKey="period" sort={sort} onToggle={toggle} /><SortableTh label={t('facility')} sortKey="facility" sort={sort} onToggle={toggle} /><SortableTh label={t('reportStatus')} sortKey="status" sort={sort} onToggle={toggle} /><SortableTh label={t('submissionDate')} sortKey="submitted" sort={sort} onToggle={toggle} /><SortableTh label={t('assessmentSummary')} sortKey="assessment" sort={sort} onToggle={toggle} /><th>{t('action')}</th></tr></thead><tbody>{sorted.map((row) => { const status = row.report?.status ?? 'not-started'; const assessment = row.report ? assessmentByReport.get(row.report.id) : undefined; return <tr key={row.assignment.id}><td><div className="cycle-period-name">{row.cycle.name}</div><div className="cycle-period-sub">{row.cycle.period} · {row.cycle.year}</div></td><td><div className="cycle-facility">{row.facility.name}</div><div className="cycle-period-sub">{row.facility.region}, {row.facility.country}</div></td><td><span className={`supplier-status status-${status}`}>{t(status === 'not-started' ? 'incomplete' : status)}</span></td><td>{row.report?.submittedAt ? new Date(row.report.submittedAt).toLocaleDateString() : '—'}</td><td>{assessment ? `${assessment.gapPercent.toFixed(1)}% · ${t(`assessmentStatus.${assessment.status}`)}` : '—'}</td><td>{row.report && isReportLocked(row.report.status) ? <Link className="cycle-action-link" to={`/supplier/reports/${row.report.id}`}>{t('viewReport')}<ArrowUpRight size={14} /></Link> : row.report ? <Link className="cycle-action-link" to={`/supplier/reports/${row.report.id}`}>{t('continueReport')}<ArrowUpRight size={14} /></Link> : <Link className="cycle-action-link" to={`/supplier/reports/new?assignmentId=${encodeURIComponent(row.assignment.id)}`}>{t('startReport')}<ArrowUpRight size={14} /></Link>}</td></tr>; })}</tbody></table></div>}</section>
  </div>;
}
