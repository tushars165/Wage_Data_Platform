import { useMemo, useState } from 'react';
import { Activity, ArrowUpRight, CalendarX, Search, SearchX } from 'lucide-react';
import type { TFunction } from 'i18next';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { SupplierCycleRow } from '../services/supplier-dashboard.service';
import { EmptyState } from '../../../shared/components/EmptyState';
import { FilterSelect } from '../../../shared/components/FilterSelect';
import { SortableTh } from '../../../shared/components/SortableTh';
import { useSortable } from '../../../shared/hooks/use-sortable';
import { getDaysUntil, getReportAction } from '../services/supplier-dashboard.service';
import { newestFirst } from '../../../shared/utils/record-order';

type StatusFilter = 'all' | 'draft' | 'pending' | 'submitted' | 'returned' | 'approved' | 'not-started';

function statusKey(row: SupplierCycleRow): string {
  return row.report?.status ?? 'not-started';
}

function actionLabel(action: ReturnType<typeof getReportAction>, t: TFunction<'supplier'>): string {
  const labels = { start: 'startReport', continue: 'continueReport', view: 'viewReport', review: 'reviewReport', closed: 'closed' } as const;
  return t(labels[action]);
}

export function ReportingCycleList({ rows }: { rows: SupplierCycleRow[] }) {
  const { t } = useTranslation('supplier');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<StatusFilter>('all');
  // Latest report activity first (not-started rows by when they were assigned) until a column is sorted.
  const filteredRows = useMemo(() => newestFirst(rows, (row) => ({ id: row.assignment.id, createdAt: row.report?.updatedAt ?? row.assignment.assignedAt })).filter((row) => {
    const searchTarget = `${row.cycle.name} ${row.cycle.period} ${row.facility.name} ${row.facility.region}`.toLocaleLowerCase();
    const queryMatches = searchTarget.includes(query.trim().toLocaleLowerCase());
    const currentStatus = statusKey(row);
    const statusMatches = status === 'all' || currentStatus === status;
    return queryMatches && statusMatches;
  }), [rows, query, status]);
  const { sorted, sort, toggle } = useSortable(filteredRows, {
    period: (row) => `${row.cycle.year}-${row.cycle.name}`,
    facility: (row) => row.facility.name,
    due: (row) => row.cycle.dueDate,
    status: (row) => statusKey(row),
    updated: (row) => row.report?.updatedAt,
  });

  const clearFilters = () => { setQuery(''); setStatus('all'); };
  return <section className="supplier-panel cycle-panel">
    <div className="supplier-panel-head"><div><h2>{t('assignedCycles')}</h2><p>{t('assignedCyclesHint')}</p></div><span className="supplier-count">{filteredRows.length}</span></div>
    <div className="cycle-tools">
      <label className="cycle-search"><Search size={16} /><span className="sr-only">{t('search')}</span><input placeholder={t('searchCycles')} value={query} onChange={(event) => setQuery(event.target.value)} /></label>
      <FilterSelect label={t('reportStatus')} icon={Activity} value={status} onChange={(event) => setStatus(event.target.value as StatusFilter)}><option value="all">{t('allStatuses')}</option><option value="not-started">{t('incomplete')}</option><option value="draft">{t('draft')}</option><option value="pending">{t('pending')}</option><option value="submitted">{t('submitted')}</option><option value="returned">{t('returned')}</option><option value="approved">{t('approved')}</option></FilterSelect>
    </div>
    {filteredRows.length === 0 ? rows.length
      ? <EmptyState variant="search" icon={SearchX} title={t('noCyclesTitle')} description={t('noCyclesText')} action={<button type="button" className="secondary-button" onClick={clearFilters}>{t('clearFilters')}</button>} />
      : <EmptyState icon={CalendarX} title={t('noAssignedTitle')} description={t('noAssignedDesc')} /> : <>
      <div className="cycle-table-wrap"><table className="cycle-table"><thead><tr><SortableTh label={t('reportingPeriod')} sortKey="period" sort={sort} onToggle={toggle} /><SortableTh label={t('facility')} sortKey="facility" sort={sort} onToggle={toggle} /><SortableTh label={t('dueDate')} sortKey="due" sort={sort} onToggle={toggle} /><SortableTh label={t('reportStatus')} sortKey="status" sort={sort} onToggle={toggle} /><SortableTh label={t('lastUpdated')} sortKey="updated" sort={sort} onToggle={toggle} /><th><span className="sr-only">{t('action')}</span></th></tr></thead><tbody>{sorted.map((row) => {
        const action = row.cycle.status === 'closed' && !row.report ? 'closed' : getReportAction(row.report);
        const days = getDaysUntil(row.cycle.dueDate);
        const statusName = row.report?.status ?? 'not-started';
        const to = row.report ? `/supplier/reports/${row.report.id}` : `/supplier/reports/new?assignmentId=${encodeURIComponent(row.assignment.id)}`;
        return <tr key={row.assignment.id}>
          <td><div className="cycle-period-name">{row.cycle.name}</div><div className="cycle-period-sub">{row.cycle.period} · {row.cycle.year}</div></td>
          <td><div className="cycle-facility">{row.facility.name}</div><div className="cycle-period-sub">{row.facility.region}, {row.facility.country}</div></td>
          <td><div className="cycle-date">{new Date(`${row.cycle.dueDate}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</div>{row.cycle.status === 'open' && <span className={`due-label${days < 0 ? ' overdue' : days <= 7 ? ' urgent' : ''}`}>{days < 0 ? t('overdue') : days === 0 ? t('dueToday') : t('dueIn', { count: days })}</span>}</td>
          <td><span className={`supplier-status status-${statusName}`}>{t(statusName === 'not-started' ? 'incomplete' : statusName)}</span></td>
          <td className="cycle-updated">{row.report ? new Date(row.report.updatedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—'}</td>
          <td className="cycle-action">{action === 'closed' ? <span className="closed-action">{actionLabel(action, t)}</span> : <Link className="cycle-action-link" to={to}>{actionLabel(action, t)}<ArrowUpRight size={14} /></Link>}</td>
        </tr>;
      })}</tbody></table></div>
      <div className="cycle-cards">{sorted.map((row) => {
        const action = row.cycle.status === 'closed' && !row.report ? 'closed' : getReportAction(row.report);
        const days = getDaysUntil(row.cycle.dueDate);
        const statusName = row.report?.status ?? 'not-started';
        const to = row.report ? `/supplier/reports/${row.report.id}` : `/supplier/reports/new?assignmentId=${encodeURIComponent(row.assignment.id)}`;
        return <article className="cycle-mobile-card" key={row.assignment.id}><div className="mobile-cycle-top"><div><strong>{row.cycle.name}</strong><small>{row.cycle.period} · {row.cycle.year}</small></div><span className={`supplier-status status-${statusName}`}>{t(statusName === 'not-started' ? 'incomplete' : statusName)}</span></div><div className="mobile-cycle-facility">{row.facility.name}<small>{row.facility.region}, {row.facility.country}</small></div><div className="mobile-cycle-bottom"><span>{t('dueDate')}: {new Date(`${row.cycle.dueDate}T00:00:00`).toLocaleDateString()} · {row.cycle.status === 'open' ? (days < 0 ? t('overdue') : t('dueIn', { count: days })) : t('closed')}</span>{action === 'closed' ? <span>{actionLabel(action, t)}</span> : <Link className="cycle-action-link" to={to}>{actionLabel(action, t)}<ArrowUpRight size={14} /></Link>}</div></article>;
      })}</div>
    </>}
  </section>;
}
