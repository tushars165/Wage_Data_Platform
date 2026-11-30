import { useMemo, useState } from 'react';
import { Activity, Filter, Search, SearchX } from 'lucide-react';
import { FilterSelect } from '../../../shared/components/FilterSelect';
import { SortableTh } from '../../../shared/components/SortableTh';
import { useSortable } from '../../../shared/hooks/use-sortable';
import { useTranslation } from 'react-i18next';
import { useSession } from '../../../app/providers/SessionProvider';
import { getRecords } from '../../../shared/services/records';
import { scopedActivities } from '../services/admin-data.service';
import { AdminEmptyState, AdminPageHeader } from '../components/AdminPrimitives';
import '../i18n';
import '../admin-portal.css';

export function AdminActivityPage() {
  const { t } = useTranslation('admin');
  const { user } = useSession();
  const [query, setQuery] = useState('');
  const [action, setAction] = useState('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const source = scopedActivities(user);
  const users = new Map(getRecords('users').map((item) => [item.id, item]));
  const suppliers = new Map(getRecords('suppliers').map((item) => [item.id, item]));
  const facilities = new Map(getRecords('facilities').map((item) => [item.id, item]));
  const cycles = new Map(getRecords('reportingCycles').map((item) => [item.id, item]));
  const reports = new Map(getRecords('wageReports').map((item) => [item.id, item]));
  const filtered = useMemo(() => source.filter((item) => {
    const day = item.createdAt.slice(0, 10);
    return (action === 'all' || item.action === action) && (!from || day >= from) && (!to || day <= to) &&
      (!query.trim() || `${item.summary} ${item.entityId} ${item.entityType} ${users.get(item.actorId)?.name ?? ''}`.toLowerCase().includes(query.trim().toLowerCase()));
  }), [source, action, from, to, query]);
  const clearFilters = () => { setQuery(''); setAction('all'); setFrom(''); setTo(''); };
  const actions = [...new Set(source.map((item) => item.action))];
  const entityLabel = (entityType: string, id: string) => entityType === 'supplier' ? suppliers.get(id)?.name ?? id : entityType === 'facility' ? facilities.get(id)?.name ?? id : entityType === 'cycle' ? cycles.get(id)?.name ?? id : entityType === 'report' ? reports.get(id)?.id ?? id : entityType === 'user' ? users.get(id)?.name ?? id : id;

  const actionLabel = (value: string) => t(`activityActions.${value}`, { defaultValue: t('activityActions.other') });
  const { sorted, sort, toggle: toggleSort } = useSortable(filtered, {
    date: (r) => Date.parse(r.createdAt), actor: (r) => users.get(r.actorId)?.name ?? r.actorId, action: (r) => actionLabel(r.action),
    entity: (r) => entityLabel(r.entityType, r.entityId), summary: (r) => r.summary,
  });

  return <div className="admin-page"><AdminPageHeader title={t('activityLog')} subtitle={t('activityIntro')} />
    <div className="admin-filter-bar activity-filter-bar"><label className="admin-search"><Search size={16} /><span className="sr-only">{t('searchActivity')}</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t('searchActivity')} /></label><FilterSelect label={t('actionFilter')} icon={Filter} value={action} onChange={(event) => setAction(event.target.value)}><option value="all">{t('allActions')}</option>{actions.map((item) => <option key={item} value={item}>{t(`activityActions.${item}`, { defaultValue: t('activityActions.other') })}</option>)}</FilterSelect><label><span>{t('fromDate')}</span><input type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></label><label><span>{t('toDate')}</span><input type="date" value={to} onChange={(event) => setTo(event.target.value)} /></label></div>
    <section className="admin-card admin-list-card"><div className="admin-card-heading"><div><h2>{t('activityLog')}</h2><p>{t('activityIntro')}</p></div><span className="admin-context-chip"><Activity size={14} />{t('sampleDisclosure')}</span></div>{filtered.length ? <div className="admin-table-scroll"><table className="admin-table"><thead><tr><SortableTh label={t('date')} sortKey="date" sort={sort} onToggle={toggleSort} /><SortableTh label={t('actor')} sortKey="actor" sort={sort} onToggle={toggleSort} /><SortableTh label={t('action')} sortKey="action" sort={sort} onToggle={toggleSort} /><SortableTh label={t('affectedEntity')} sortKey="entity" sort={sort} onToggle={toggleSort} /><SortableTh label={t('summary')} sortKey="summary" sort={sort} onToggle={toggleSort} /></tr></thead><tbody>{sorted.map((entry) => <tr key={entry.id}><td>{new Date(entry.createdAt).toLocaleString()}</td><td>{users.get(entry.actorId)?.name ?? entry.actorId}</td><td><span className="admin-event-pill">{t(`activityActions.${entry.action}`, { defaultValue: t('activityActions.other') })}</span></td><td>{entityLabel(entry.entityType, entry.entityId)}</td><td>{entry.summary}</td></tr>)}</tbody></table></div> : (source.length === 0 ? <AdminEmptyState icon={Activity} text={t('noActivityTitle')} description={t('emptyActivityDesc')} /> : <AdminEmptyState variant="search" icon={SearchX} text={t('noActivity')} description={t('noResultsDesc')} action={<button type="button" className="admin-secondary-button" onClick={clearFilters}>{t('clearFilters')}</button>} />)}</section>
  </div>;
}
