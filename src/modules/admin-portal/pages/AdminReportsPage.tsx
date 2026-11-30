import { useMemo, useState } from 'react';
import { Activity, ArrowLeftRight, CalendarRange, Download, Factory, FileSearch, FileText, Handshake, Info, Search, SearchX } from 'lucide-react';
import { FilterByLabel, FilterSelect } from '../../../shared/components/FilterSelect';
import { SortableTh } from '../../../shared/components/SortableTh';
import { useSortable } from '../../../shared/hooks/use-sortable';
import { useTranslation } from 'react-i18next';
import { useSession } from '../../../app/providers/SessionProvider';
import { getRecords } from '../../../shared/services/records';
import type { Facility, ReportingAssignment, ReportingCycle, Supplier, WageReport } from '../../../shared/types';
import { canManage, getAdminScope } from '../services/admin-data.service';
import { exportReportsSummary } from '../services/excel-export.service';
import { Link } from 'react-router-dom';
import { AdminEmptyState, AdminPageHeader } from '../components/AdminPrimitives';
import { CountryFilter } from '../../../shared/components/CountryFilter';
import '../i18n';
import '../admin-portal.css';
import { newestFirst } from '../../../shared/utils/record-order';

interface ReportRow { assignment: ReportingAssignment; facility: Facility; supplier: Supplier; cycle: ReportingCycle; report?: WageReport; }

export function AdminReportsPage() {
  const { t } = useTranslation('admin');
  const { user } = useSession();
  const scope = useMemo(() => getAdminScope(user), [user]);
  const canAssign = canManage(user, 'assign-cycles');
  const [query, setQuery] = useState('');
  const [supplierId, setSupplierId] = useState('all');
  const [facilityId, setFacilityId] = useState('all');
  const [country, setCountry] = useState('all');
  const [cycleId, setCycleId] = useState('all');
  const [status, setStatus] = useState('all');
  const [compareIds, setCompareIds] = useState<[string, string]>(['', '']);
  const suppliers = new Map(scope.suppliers.map((item) => [item.id, item]));
  const facilities = new Map(scope.facilities.map((item) => [item.id, item]));
  const cycles = new Map(scope.cycles.map((item) => [item.id, item]));
  const reportMap = new Map(getRecords('wageReports').map((item) => [item.assignmentId, item]));
  const rows: ReportRow[] = scope.assignments.flatMap((assignment) => {
    const facility = facilities.get(assignment.facilityId);
    const cycle = cycles.get(assignment.cycleId);
    const supplier = facility ? suppliers.get(facility.supplierId) : undefined;
    if (!facility || !cycle || !supplier) return [];
    return [{ assignment, facility, cycle, supplier, report: reportMap.get(assignment.id) }];
  });
  // Latest report activity first (submitted, reviewed, edited; not-started rows by when they were assigned) until a column is sorted.
  const filtered = newestFirst(rows, (row) => ({ id: row.assignment.id, createdAt: row.report?.updatedAt ?? row.assignment.assignedAt })).filter((row) => {
    const reportStatus = row.report?.status ?? 'not-started';
    const term = query.trim().toLowerCase();
    return (!term || `${row.supplier.name} ${row.facility.name} ${row.cycle.name} ${row.report?.id ?? ''}`.toLowerCase().includes(term)) &&
      (supplierId === 'all' || row.supplier.id === supplierId) && (facilityId === 'all' || row.facility.id === facilityId) &&
      (country === 'all' || row.facility.country === country || row.facility.region === country) && (cycleId === 'all' || row.cycle.id === cycleId) &&
      (status === 'all' || reportStatus === status);
  });
  const assessments = getRecords('wageAssessments');
  const [exportError, setExportError] = useState(false);
  const exportSummary = () => { setExportError(false); exportReportsSummary(sorted.map((row) => ({ ...row, assessment: row.report ? assessments.find((item) => item.reportId === row.report?.id) : undefined })), t).catch(() => setExportError(true)); };
  const clearFilters = () => { setQuery(''); setSupplierId('all'); setFacilityId('all'); setCountry('all'); setCycleId('all'); setStatus('all'); };
  const { sorted, sort, toggle: toggleSort } = useSortable(filtered, {
    supplier: (r) => r.supplier.name, facility: (r) => r.facility.name, period: (r) => `${r.cycle.year} ${r.cycle.period}`,
    status: (r) => t(`statuses.${r.report?.status ?? 'not-started'}`), updated: (r) => (r.report ? Date.parse(r.report.updatedAt) : null),
    assessment: (r) => { const a = r.report ? assessments.find((item) => item.reportId === r.report?.id) : undefined; return a ? t(`assessmentStates.${a.status}`) : null; },
  });
  const reportIds = filtered.flatMap((row) => row.report ? [row.report.id] : []);
  const reportById = new Map(getRecords('wageReports').map((report) => [report.id, report]));
  const compareA = reportById.get(compareIds[0]);
  const compareB = reportById.get(compareIds[1]);

  return <div className="admin-page"><AdminPageHeader title={t('reportMonitoring')} subtitle={t('reportMonitoringIntro')} action={<button type="button" className="admin-secondary-button" onClick={exportSummary} disabled={sorted.length === 0}><Download size={16} />{t('excel.exportSummary')}</button>} />
    {exportError && <p className="admin-form-error" role="alert">{t('excel.exportFailed')}</p>}
    <div className="info-callout"><Info size={18} /><p>{t('reportsHowTo')}</p>{canAssign && <Link className="admin-link-button" to="/admin/reporting-cycles">{t('reportsHowToLink')}</Link>}</div>
    <section className="admin-card admin-list-card"><div className="admin-list-toolbar report-filter-toolbar"><label className="admin-search"><Search size={16} /><span className="sr-only">{t('searchReports')}</span><input placeholder={t('searchReports')} value={query} onChange={(event) => setQuery(event.target.value)} /></label><FilterByLabel>{t('filter')}</FilterByLabel><FilterSelect label={t('supplierFilter')} icon={Handshake} value={supplierId} onChange={(event) => setSupplierId(event.target.value)}><option value="all">{t('allSuppliers')}</option>{scope.suppliers.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</FilterSelect><FilterSelect label={t('facilityFilter')} icon={Factory} value={facilityId} onChange={(event) => setFacilityId(event.target.value)}><option value="all">{t('allFacilities')}</option>{scope.facilities.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</FilterSelect><CountryFilter label={t('countryFilter')} value={country} onChange={(next) => { setCountry(next); }} options={[...new Set(scope.facilities.flatMap((item) => [item.country, item.region]))]} allLabel={t('allCountries')} /><FilterSelect label={t('cycleFilter')} icon={CalendarRange} value={cycleId} onChange={(event) => setCycleId(event.target.value)}><option value="all">{t('allCycles')}</option>{scope.cycles.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</FilterSelect><FilterSelect label={t('statusFilter')} icon={Activity} value={status} onChange={(event) => setStatus(event.target.value)}><option value="all">{t('allStatuses')}</option>{['not-started', 'draft', 'pending', 'submitted', 'returned', 'approved'].map((item) => <option value={item} key={item}>{t(`statuses.${item}`)}</option>)}</FilterSelect></div>
      {filtered.length ? <div className="admin-table-scroll"><table className="admin-table"><thead><tr><SortableTh label={t('supplier')} sortKey="supplier" sort={sort} onToggle={toggleSort} /><SortableTh label={t('facility')} sortKey="facility" sort={sort} onToggle={toggleSort} /><SortableTh label={t('periodLabel')} sortKey="period" sort={sort} onToggle={toggleSort} /><SortableTh label={t('status')} sortKey="status" sort={sort} onToggle={toggleSort} /><SortableTh label={t('updated')} sortKey="updated" sort={sort} onToggle={toggleSort} /><SortableTh label={t('assessment')} sortKey="assessment" sort={sort} onToggle={toggleSort} /><th>{t('action')}</th></tr></thead><tbody>{sorted.map((row) => { const assessment = row.report ? assessments.find((item) => item.reportId === row.report?.id) : undefined; return <tr key={row.report?.id ?? row.facility.id + row.cycle.id}><td>{row.supplier.name}</td><td>{row.facility.name}<small className="admin-cell-sub">{row.facility.country} · {row.facility.region}</small></td><td>{row.cycle.period} · {row.cycle.year}</td><td><span className={`admin-status ${row.report?.status ?? 'not-started'}`}>{t(`statuses.${row.report?.status ?? 'not-started'}`)}</span></td><td>{row.report ? new Date(row.report.updatedAt).toLocaleDateString() : '—'}</td><td>{assessment ? t(`assessmentStates.${assessment.status}`) : '—'}</td><td>{row.report ? <Link className="admin-link-button" to={`/admin/reports/${row.report.id}`}>{t('viewReport')}<FileSearch size={14} /></Link> : '—'}</td></tr>; })}</tbody></table></div> : (rows.length === 0 ? <AdminEmptyState icon={FileText} text={t('noReports')} description={t('emptyReportsDesc')} /> : <AdminEmptyState variant="search" icon={SearchX} title={t('noReports')} description={t('noResultsDesc')} action={<button type="button" className="admin-secondary-button" onClick={clearFilters}>{t('clearFilters')}</button>} />)}
    </section>
    <section className="admin-card compare-card"><div className="admin-card-heading"><div><h2>{t('comparePeriods')}</h2><p>{t('sampleDisclosure')}</p></div><ArrowLeftRight size={18} /></div><div className="admin-compare-selects"><label><span>{t('report')}</span><FilterSelect label={t('selectComparison')} icon={ArrowLeftRight} value={compareIds[0]} onChange={(event) => setCompareIds(([_, second]) => [event.target.value, second])}><option value="">{t('selectComparison')}</option>{reportIds.map((id) => <option value={id} key={id}>{id} · {rows.find((row) => row.report?.id === id)?.cycle.name}</option>)}</FilterSelect></label><label><span>{t('report')}</span><FilterSelect label={t('selectComparison')} icon={ArrowLeftRight} value={compareIds[1]} onChange={(event) => setCompareIds(([first]) => [first, event.target.value])}><option value="">{t('selectComparison')}</option>{reportIds.filter((id) => id !== compareIds[0]).map((id) => <option value={id} key={id}>{id} · {rows.find((row) => row.report?.id === id)?.cycle.name}</option>)}</FilterSelect></label></div>{reportIds.length < 2 && <AdminEmptyState variant="compact" icon={ArrowLeftRight} text={t('noCompareTitle')} description={t('noCompareDesc')} />}{compareA && compareB && <div className="admin-comparison-grid"><span>{t('status')}</span><strong>{t(`statuses.${compareA.status}`)}</strong><strong>{t(`statuses.${compareB.status}`)}</strong><span>{t('submissionDate')}</span><strong>{compareA.submittedAt ? new Date(compareA.submittedAt).toLocaleDateString() : '—'}</strong><strong>{compareB.submittedAt ? new Date(compareB.submittedAt).toLocaleDateString() : '—'}</strong><span>{t('assessment')}</span><strong>{assessments.find((item) => item.reportId === compareA.id)?.status ?? '—'}</strong><strong>{assessments.find((item) => item.reportId === compareB.id)?.status ?? '—'}</strong></div>}</section>
    
  </div>;
}

