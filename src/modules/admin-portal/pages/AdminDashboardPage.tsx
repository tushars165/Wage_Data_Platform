import { isReportComplete } from '../../../shared/utils/report-status';
import { useMemo, useState } from 'react';
import { Activity, ArrowRight, BarChart3, Building2, CalendarRange, CheckCircle2, Factory, FileText, Globe2, Handshake, Layers, Network, Sparkles, Users, SearchX, type LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { FilterByLabel, FilterSelect } from '../../../shared/components/FilterSelect';
import { ActivityTimeline } from '../../../shared/components/ActivityTimeline';
import { useSession } from '../../../app/providers/SessionProvider';
import { getRecords } from '../../../shared/services/records';
import type { OperatingModel } from '../../../shared/types';
import { getAdminScope } from '../services/admin-data.service';
import { AdminEmptyState } from '../components/AdminPrimitives';
import { CountryLabel } from '../../../shared/components/CountrySelect';
import { CountryFilter } from '../../../shared/components/CountryFilter';
import '../i18n';
import '../admin-portal.css';

export function AdminDashboardPage() {
  const { t } = useTranslation('admin');
  const { user } = useSession();
  const [partnerId, setPartnerId] = useState('all');
  const [country, setCountry] = useState('all');
  const [cycleId, setCycleId] = useState('all');
  const [model, setModel] = useState<'all' | OperatingModel>('all');
  const scope = useMemo(() => getAdminScope(user), [user]);
  const visiblePartnerIds = new Set(scope.suppliers.map((supplier) => supplier.partnerId));
  const partners = getRecords('partners').filter((partner) => visiblePartnerIds.has(partner.id));
  const countries = [...new Set(scope.facilities.map((facility) => facility.country))].sort();
  const filteredSuppliers = scope.suppliers.filter((supplier) => (partnerId === 'all' || supplier.partnerId === partnerId) && (model === 'all' || supplier.operatingModel === model));
  const supplierIds = new Set(filteredSuppliers.map((supplier) => supplier.id));
  const filteredFacilities = scope.facilities.filter((facility) => supplierIds.has(facility.supplierId) && (country === 'all' || facility.country === country));
  const facilityIds = new Set(filteredFacilities.map((facility) => facility.id));
  const cycleIds = new Set(scope.cycles.filter((cycle) => cycleId === 'all' || cycle.id === cycleId).map((cycle) => cycle.id));
  const assignments = scope.assignments.filter((assignment) => facilityIds.has(assignment.facilityId) && cycleIds.has(assignment.cycleId));
  const assignmentIds = new Set(assignments.map((assignment) => assignment.id));
  const reports = getRecords('wageReports').filter((report) => assignmentIds.has(report.assignmentId) && supplierIds.has(report.supplierId));
  const reportIds = new Set(reports.map((report) => report.id));
  const assessments = getRecords('wageAssessments').filter((assessment) => reportIds.has(assessment.reportId));
  const activities = getRecords('activityLogs').filter((activity) => reportIds.has(activity.entityId) || facilityIds.has(activity.entityId) || supplierIds.has(activity.entityId) || cycleIds.has(activity.entityId) || activity.actorId === user?.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 5);
  // Counted per assignment, so each facility-cycle counts once and completion cannot pass 100%.
  const reportByAssignment = new Map(reports.map((report) => [report.assignmentId, report]));
  const submitted = assignments.filter((assignment) => isReportComplete(reportByAssignment.get(assignment.id)?.status)).length;
  const draft = assignments.filter((assignment) => reportByAssignment.get(assignment.id)?.status === 'draft').length;
  const pending = assignments.filter((assignment) => {
    const status = reportByAssignment.get(assignment.id)?.status;
    return !status || status === 'pending' || status === 'returned';
  }).length;
  const completion = assignments.length ? Math.min(100, Math.round((submitted / assignments.length) * 100)) : 0;
  const countryCounts = filteredFacilities.reduce<Record<string, number>>((result, facility) => { result[facility.country] = (result[facility.country] ?? 0) + 1; return result; }, {});

  const totalCycles = scope.cycles.length;
  const activeSuppliers = filteredSuppliers.filter((item) => item.status === 'active').length;
  const activeFacilities = filteredFacilities.filter((item) => item.status === 'active').length;
  const openCycles = scope.cycles.filter((cycle) => cycle.status === 'open' && cycleIds.has(cycle.id)).length;
  const assignmentTotal = assignments.length;
  const pct = (part: number, total: number) => (total ? Math.min(100, Math.round((part / total) * 100)) : 0);
  const cards = [
    { label: t('supplierTotal'), value: filteredSuppliers.length, icon: Building2, tone: 'blue', sub: t('kpiActive', { count: activeSuppliers }), progress: null },
    { label: t('facilityTotal'), value: filteredFacilities.length, icon: Factory, tone: 'violet', sub: t('kpiActive', { count: activeFacilities }), progress: null },
    { label: t('activeCycles'), value: openCycles, icon: CalendarRange, tone: 'green', sub: t('kpiOf', { total: totalCycles }), progress: pct(openCycles, totalCycles) },
    { label: t('submittedReports'), value: submitted, icon: CheckCircle2, tone: 'cyan', sub: t('kpiOf', { total: assignmentTotal }), progress: pct(submitted, assignmentTotal) },
    { label: t('draftReports'), value: draft, icon: FileText, tone: 'amber', sub: t('kpiOf', { total: assignmentTotal }), progress: pct(draft, assignmentTotal) },
    { label: t('pendingReports'), value: Math.max(0, pending), icon: Users, tone: 'rose', sub: t('kpiOf', { total: assignmentTotal }), progress: pct(Math.max(0, pending), assignmentTotal) },
  ];
  const assessmentData = [
    { key: 'above', label: t('aboveBenchmark'), value: assessments.filter((item) => item.status === 'above').length, color: 'var(--success)' },
    { key: 'near', label: t('nearBenchmark'), value: assessments.filter((item) => item.status === 'near').length, color: 'var(--warning)' },
    { key: 'below', label: t('belowBenchmark'), value: assessments.filter((item) => item.status === 'below').length, color: 'var(--danger)' },
  ];
  const assessedTotal = assessmentData.reduce((sum, item) => sum + item.value, 0);
  const countryRows = Object.entries(countryCounts).sort((a, b) => b[1] - a[1]).slice(0, 7);
  const maxCountry = Math.max(1, ...Object.values(countryCounts));
  const reset = () => { setPartnerId('all'); setCountry('all'); setCycleId('all'); setModel('all'); };
  const ring = 2 * Math.PI * 54;
  const contextLabel = user?.role === 'partner-admin' ? t('partnerManaged') : user?.role.startsWith('organization') ? t('organizationManaged') : t('allModels');
  const quick = [
    { to: '/admin/suppliers', label: t('openSuppliers'), icon: Building2, tone: 'blue' },
    { to: '/admin/facilities', label: t('openFacilities'), icon: Factory, tone: 'violet' },
    { to: '/admin/reports', label: t('openReports'), icon: FileText, tone: 'green' },
    { to: '/admin/analytics', label: t('openAnalytics'), icon: BarChart3, tone: 'amber' },
  ];

  const hasFilters = partnerId !== 'all' || country !== 'all' || cycleId !== 'all' || model !== 'all';
  const clearFilters = () => { setPartnerId('all'); setCountry('all'); setCycleId('all'); setModel('all'); };
  const cardEmpty = (icon: LucideIcon, descKey: string) => hasFilters
    ? <AdminEmptyState variant="compact" icon={SearchX} title={t('noResultsTitle')} description={t('noResultsDesc')} action={<button type="button" className="admin-secondary-button" onClick={clearFilters}>{t('clearFilters')}</button>} />
    : <AdminEmptyState variant="compact" icon={icon} text={t('noData')} description={t(descKey)} />;
  return <div className="admin-page admin-dashboard-page">
    <section className="dash-hero">
      <div className="dash-hero-copy">
        <span className="dash-hero-chip"><Sparkles size={14} />{contextLabel}</span>
        <h1>{t('welcomeBack')}, {user?.name.split(' ')[0]}</h1>
        <p>{t('intro')}</p>
        <div className="dash-hero-actions">
          <Link to="/admin/reports" className="dash-hero-btn primary">{t('openReports')}<ArrowRight size={16} /></Link>
          <Link to="/admin/analytics" className="dash-hero-btn">{t('openAnalytics')}</Link>
        </div>
      </div>
      <div className="dash-hero-next"><span className="dash-hero-next-label"><Users size={14} />{t('pendingReports')}</span><strong className="dash-hero-big">{Math.max(0, pending)}</strong><span>{t('kpiOf', { total: assignmentTotal })}</span><Link to="/admin/reports" className="dash-due">{t('openReports')}</Link></div>
      <div className="dash-hero-stats">
        <div className="dash-ring" role="img" aria-label={`${t('completion')} ${completion}%`}>
          <svg viewBox="0 0 128 128"><circle cx="64" cy="64" r="54" className="dash-ring-track" /><circle cx="64" cy="64" r="54" className="dash-ring-value" strokeDasharray={ring} strokeDashoffset={ring - (ring * completion) / 100} /></svg>
          <div><strong>{completion}%</strong><span>{t('completeLabel')}</span></div>
        </div>
        <div className="dash-hero-meta">
          <span>{t('completion')}</span>
          <strong>{submitted} / {assignmentTotal}</strong>
          <small>{t('submittedReports')}</small>
        </div>
      </div>
    </section>

    <section className="filter-toolbar">
      <FilterByLabel>{t('filter')}:</FilterByLabel>
      <FilterSelect label={t('partnerFilter')} icon={Handshake} value={partnerId} onChange={(event) => setPartnerId(event.target.value)}><option value="all">{t('allPartners')}</option>{partners.map((partner) => <option key={partner.id} value={partner.id}>{partner.name}</option>)}</FilterSelect>
      <CountryFilter label={t('countryFilter')} value={country} onChange={(next) => { setCountry(next); }} options={countries} allLabel={t('allCountries')} />
      <FilterSelect label={t('cycleFilter')} icon={CalendarRange} value={cycleId} onChange={(event) => setCycleId(event.target.value)}><option value="all">{t('allCycles')}</option>{scope.cycles.map((cycle) => <option key={cycle.id} value={cycle.id}>{cycle.name}</option>)}</FilterSelect>
      <FilterSelect label={t('modelFilter')} icon={Network} value={model} onChange={(event) => setModel(event.target.value as 'all' | OperatingModel)}><option value="all">{t('allModels')}</option><option value="partner-managed">{t('partnerManaged')}</option><option value="organization-managed">{t('organizationManaged')}</option></FilterSelect>
      <button className="admin-link-button" type="button" onClick={reset}>{t('clearFilters')}</button>
    </section>

    <div className="admin-kpi-grid">{cards.map(({ label, value, icon: Icon, tone, sub, progress }) => <article className={`admin-kpi-card tone-${tone}`} key={label}>
      <span className={`admin-kpi-icon ${tone}`}><Icon size={22} /></span>
      <span className="kpi-label">{label}</span>
      <strong>{value}</strong>
      <div className="kpi-foot"><small>{sub}</small><b>{progress}%</b></div>
      {progress !== null && <div className="kpi-bar"><i style={{ width: `${progress}%` }} /></div>}
    </article>)}</div>

    <div className="admin-dashboard-grid">
      <section className="admin-card country-card"><div className="admin-card-heading"><div><h2>{t('countryOverview')}</h2><p>{t('facilityTotal')}</p></div><Globe2 size={18} /></div>{countryRows.length ? <div className="country-bars">{countryRows.map(([name, count]) => <div className="country-bar-row" key={name}><span><CountryLabel country={name} /></span><div><i style={{ width: `${Math.max(8, (count / maxCountry) * 100)}%` }} /></div><strong>{count}</strong></div>)}</div> : cardEmpty(Globe2, 'emptyCountryOverviewDesc')}</section>

      <section className="admin-card assessment-card"><div className="admin-card-heading"><div><h2>{t('assessmentSummary')}</h2><p>{t('sampleDisclosure')}</p></div><BarChart3 size={18} /></div>
        <div className="assessment-donut-wrap">
          <div className="assessment-donut">
            <ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={assessedTotal ? assessmentData.filter((item) => item.value > 0) : [{ key: 'none', label: '', value: 1, color: 'var(--secondary)' }]} dataKey="value" nameKey="label" innerRadius="66%" outerRadius="92%" paddingAngle={assessmentData.filter((item) => item.value > 0).length > 1 ? 4 : 0} stroke="var(--card)" strokeWidth={2} startAngle={90} endAngle={-270}>{(assessedTotal ? assessmentData.filter((item) => item.value > 0) : [{ key: 'none', color: 'var(--secondary)' }]).map((item) => <Cell key={item.key} fill={item.color} />)}</Pie>{assessedTotal > 0 && <Tooltip />}</PieChart></ResponsiveContainer>
            <div className="assessment-donut-center"><strong>{assessedTotal}</strong><span>{t('assessedLabel')}</span></div>
          </div>
          <div className="assessment-status-list">{assessmentData.map((item) => <div key={item.key}><span className="assessment-dot" style={{ background: item.color }} />{item.label}<strong>{item.value}</strong></div>)}</div>
        </div>
      </section>

      <section className="admin-card activity-card"><div className="admin-card-heading"><div><h2>{t('recentActivity')}</h2><p>{t('sampleDisclosure')}</p></div><Activity size={18} /></div>{activities.length ? <ActivityTimeline items={activities.map((item) => { const actor = getRecords('users').find((candidate) => candidate.id === item.actorId); return { id: item.id, action: item.action, title: t(`activityActions.${item.action}`, { defaultValue: t('activityActions.other') }), description: item.summary, by: t('activityBy', { name: actor?.name ?? item.actorId }), date: new Date(item.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) }; })} /> : cardEmpty(Activity, 'emptyRecentActivityDesc')}</section>

      <section className="admin-card shortcuts-card"><div className="admin-card-heading"><div><h2>{t('quickActions')}</h2><p>{t('operatingContextNotice')}</p></div><Layers size={18} /></div><div className="quick-grid">{quick.map(({ to, label, icon: Icon, tone }) => <Link to={to} key={to} className="quick-tile"><span className={`admin-kpi-icon ${tone}`}><Icon size={20} /></span><span>{label}</span><ArrowRight size={15} /></Link>)}</div></section>
    </div>
  </div>;
}
