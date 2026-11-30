import { isReportComplete } from '../../../shared/utils/report-status';
import { useMemo, useState } from 'react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { BarChart3, CalendarRange, Globe2, Network, Scale, SearchX, TrendingUp, type LucideIcon } from 'lucide-react';
import { FilterByLabel, FilterSelect } from '../../../shared/components/FilterSelect';
import { SortableTh } from '../../../shared/components/SortableTh';
import { useSortable } from '../../../shared/hooks/use-sortable';
import { useTranslation } from 'react-i18next';
import { useSession } from '../../../app/providers/SessionProvider';
import { getRecords } from '../../../shared/services/records';
import type { OperatingModel } from '../../../shared/types';
import { getAdminScope } from '../services/admin-data.service';
import { AdminEmptyState, AdminPageHeader } from '../components/AdminPrimitives';
import { AskDataPanel } from '../components/AskDataPanel';
import { CountryLabel } from '../../../shared/components/CountrySelect';
import { CountryFilter } from '../../../shared/components/CountryFilter';
import '../i18n';
import '../admin-portal.css';
import { newestFirst } from '../../../shared/utils/record-order';

const chartColors = ['var(--primary)', 'var(--success)', 'var(--warning)', 'var(--danger)', 'var(--info)'];

export function AdminAnalyticsPage() {
  const { t } = useTranslation('admin');
  const { user } = useSession();
  const scope = useMemo(() => getAdminScope(user), [user]);
  const [country, setCountry] = useState('all');
  const [cycleId, setCycleId] = useState('all');
  const [model, setModel] = useState<'all' | OperatingModel>('all');
  const filteredSuppliers = scope.suppliers.filter((supplier) => model === 'all' || supplier.operatingModel === model);
  const supplierIds = new Set(filteredSuppliers.map((supplier) => supplier.id));
  const facilities = scope.facilities.filter((facility) => supplierIds.has(facility.supplierId) && (country === 'all' || facility.country === country));
  const facilityIds = new Set(facilities.map((facility) => facility.id));
  const assignments = scope.assignments.filter((assignment) => facilityIds.has(assignment.facilityId) && (cycleId === 'all' || assignment.cycleId === cycleId));
  const assignmentIds = new Set(assignments.map((assignment) => assignment.id));
  const reports = getRecords('wageReports').filter((report) => assignmentIds.has(report.assignmentId) && supplierIds.has(report.supplierId));
  const reportIds = new Set(reports.map((report) => report.id));
  const assessments = getRecords('wageAssessments').filter((assessment) => reportIds.has(assessment.reportId));
  const facilityById = new Map(facilities.map((facility) => [facility.id, facility]));
  const reportById = new Map(reports.map((report) => [report.id, report]));
  const completionByRegion = Object.values(assignments.reduce<Record<string, { region: string; assigned: number; submitted: number }>>((result, assignment) => {
    const facility = facilityById.get(assignment.facilityId);
    if (!facility) return result;
    const key = facility.region || facility.country;
    result[key] ??= { region: key, assigned: 0, submitted: 0 };
    result[key].assigned += 1;
    if (isReportComplete(reports.find((report) => report.assignmentId === assignment.id)?.status)) result[key].submitted += 1;
    return result;
  }, {})).map((item) => ({ ...item, completion: item.assigned ? Math.round((item.submitted / item.assigned) * 100) : 0 }));
  const facilityGaps = assessments.flatMap((assessment) => {
    const report = reportById.get(assessment.reportId);
    const facility = report ? facilityById.get(report.facilityId) : undefined;
    return facility ? [{ facility: facility.name, region: facility.region, gap: assessment.gapPercent, currency: report?.wageComponents[0]?.currency ?? 'USD' }] : [];
  });
  const distribution = [
    { label: '< -10%', count: assessments.filter((item) => item.gapPercent < -10).length },
    { label: '-10% to 0%', count: assessments.filter((item) => item.gapPercent >= -10 && item.gapPercent < 0).length },
    { label: '0% to 10%', count: assessments.filter((item) => item.gapPercent >= 0 && item.gapPercent <= 10).length },
    { label: '> 10%', count: assessments.filter((item) => item.gapPercent > 10).length },
  ];
  const historical = scope.cycles.filter((cycle) => cycleId === 'all' || cycle.id === cycleId).sort((a, b) => a.startDate.localeCompare(b.startDate)).map((cycle) => {
    const cycleAssignments = assignments.filter((item) => item.cycleId === cycle.id);
    const submitted = cycleAssignments.filter((assignment) => isReportComplete(reports.find((report) => report.assignmentId === assignment.id)?.status)).length;
    const cycleAssessments = assessments.filter((assessment) => reports.some((report) => report.id === assessment.reportId && report.cycleId === cycle.id));
    const gap = cycleAssessments.length ? cycleAssessments.reduce((sum, item) => sum + item.gapPercent, 0) / cycleAssessments.length : null;
    return { period: cycle.period, cycle: cycle.name, completion: cycleAssignments.length ? Math.round((submitted / cycleAssignments.length) * 100) : 0, gap };
  });
  const benchmarks = getRecords('regionalBenchmarks').filter((benchmark) => facilities.some((facility) => facility.country === benchmark.country));
  const countrySummary = Object.values(facilities.reduce<Record<string, { country: string; facilities: number; suppliers: Set<string>; assignments: number; submitted: number }>>((result, facility) => {
    result[facility.country] ??= { country: facility.country, facilities: 0, suppliers: new Set(), assignments: 0, submitted: 0 };
    result[facility.country].facilities += 1; result[facility.country].suppliers.add(facility.supplierId);
    const facilityAssignments = assignments.filter((assignment) => assignment.facilityId === facility.id);
    result[facility.country].assignments += facilityAssignments.length;
    // Only reports for the assignments counted above (same cycles), once each.
    result[facility.country].submitted += facilityAssignments.filter((assignment) => isReportComplete(reports.find((report) => report.assignmentId === assignment.id)?.status)).length;
    return result;
  }, {})).map((item) => ({ ...item, suppliers: item.suppliers.size }));

  const { sorted: sortedBenchmarks, sort: benchmarkSort, toggle: toggleBenchmark } = useSortable(newestFirst(benchmarks), {
    country: (r) => r.country, region: (r) => r.region, benchmark: (r) => r.monthlyLivingWage, currency: (r) => r.currency, effective: (r) => r.effectiveFrom,
  });
  const { sorted: sortedCountries, sort: countrySort, toggle: toggleCountry } = useSortable(countrySummary, {
    country: (r) => r.country, suppliers: (r) => r.suppliers, facilities: (r) => r.facilities, submitted: (r) => r.submitted,
    completion: (r) => (r.assignments ? r.submitted / r.assignments : 0),
  });

  const chartTooltip = { background: 'var(--popover)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', color: 'var(--foreground)' };
  const chartAxis = { fill: 'var(--muted-foreground)', fontSize: 12 };
  const hasFilters = country !== 'all' || cycleId !== 'all' || model !== 'all';
  const clearFilters = () => { setCountry('all'); setCycleId('all'); setModel('all'); };
  const chartEmpty = (icon: LucideIcon, descKey: string) => hasFilters
    ? <AdminEmptyState variant="search" icon={SearchX} title={t('noResultsTitle')} description={t('noResultsDesc')} action={<button type="button" className="admin-secondary-button" onClick={clearFilters}>{t('clearFilters')}</button>} />
    : <AdminEmptyState icon={icon} text={t('noAnalytics')} description={t(descKey)} />;
  return <div className="admin-page"><AdminPageHeader title={t('regionalAnalytics')} subtitle={t('analyticsIntro')} />
    <div className="admin-filter-bar analytics-filters"><FilterByLabel>{t('filter')}</FilterByLabel><CountryFilter label={t('countryFilter')} value={country} onChange={(next) => { setCountry(next); }} options={[...new Set(scope.facilities.map((item) => item.country))].sort()} allLabel={t('allCountries')} /><FilterSelect label={t('cycleFilter')} icon={CalendarRange} value={cycleId} onChange={(event) => setCycleId(event.target.value)}><option value="all">{t('allCycles')}</option>{scope.cycles.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</FilterSelect><FilterSelect label={t('modelFilter')} icon={Network} value={model} onChange={(event) => setModel(event.target.value as 'all' | OperatingModel)}><option value="all">{t('allModels')}</option><option value="partner-managed">{t('partnerManaged')}</option><option value="organization-managed">{t('organizationManaged')}</option></FilterSelect><span className="admin-sample-chip">{t('sampleDisclosure')}</span></div>
    <AskDataPanel scope={{ facilities, suppliers: filteredSuppliers, cycles: scope.cycles, assignments: scope.assignments.filter((assignment) => facilityIds.has(assignment.facilityId)) }} />
    <div className="admin-analytics-grid"><section className="admin-card analytics-chart-card"><div className="admin-card-heading"><div><h2>{t('completionByRegion')}</h2><p>{t('percent')} · {t('count')}</p></div></div>{completionByRegion.length ? <div className="admin-chart"><ResponsiveContainer width="100%" height="100%"><BarChart data={completionByRegion} margin={{ top: 10, right: 14, bottom: 5, left: 0 }}><CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} /><XAxis dataKey="region" tick={chartAxis} axisLine={{ stroke: 'var(--border)' }} tickLine={false} /><YAxis yAxisId="left" domain={[0, 100]} tick={chartAxis} axisLine={false} tickLine={false} unit="%" /><YAxis yAxisId="right" orientation="right" tick={chartAxis} axisLine={false} tickLine={false} /><Tooltip contentStyle={chartTooltip} /><Bar yAxisId="left" dataKey="completion" name={t('percent')} fill="var(--primary)" radius={[4, 4, 0, 0]} maxBarSize={44} /><Bar yAxisId="right" dataKey="assigned" name={t('count')} fill="var(--success)" radius={[4, 4, 0, 0]} maxBarSize={44} /></BarChart></ResponsiveContainer></div> : chartEmpty(BarChart3, 'emptyChartRegionDesc')}</section>
      <section className="admin-card analytics-chart-card"><div className="admin-card-heading"><div><h2>{t('gapComparison')}</h2><p>{t('percent')} · {t('sampleDisclosure')}</p></div></div>{facilityGaps.length ? <div className="admin-chart"><ResponsiveContainer width="100%" height="100%"><BarChart data={facilityGaps} margin={{ top: 10, right: 12, bottom: 4, left: 0 }}><CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} /><XAxis dataKey="facility" tick={chartAxis} angle={-35} textAnchor="end" interval={0} height={78} tickFormatter={(value: string) => (value.length > 14 ? `${value.slice(0, 13)}…` : value)} axisLine={{ stroke: 'var(--border)' }} tickLine={false} /><YAxis tick={chartAxis} axisLine={false} tickLine={false} unit="%" /><Tooltip contentStyle={chartTooltip} formatter={(value) => [`${Number(value).toFixed(1)}%`, t('wageGap')]} labelFormatter={(label) => `${label}`} /><Bar dataKey="gap" name={t('wageGap')} fill="var(--primary)" radius={[4, 4, 0, 0]} maxBarSize={44} /></BarChart></ResponsiveContainer></div> : chartEmpty(BarChart3, 'emptyChartGapDesc')}</section>
      <section className="admin-card analytics-chart-card"><div className="admin-card-heading"><div><h2>{t('gapDistribution')}</h2><p>{t('count')} · {t('sampleDisclosure')}</p></div></div>{assessments.length ? <div className="admin-chart"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={distribution.filter((item) => item.count > 0)} dataKey="count" nameKey="label" innerRadius="64%" outerRadius="90%" paddingAngle={distribution.filter((item) => item.count > 0).length > 1 ? 3 : 0} stroke="var(--card)" strokeWidth={2}>{distribution.map((item, index) => item.count > 0 ? <Cell key={item.label} fill={chartColors[index % chartColors.length]} /> : null)}</Pie><Tooltip contentStyle={chartTooltip} /></PieChart></ResponsiveContainer></div> : chartEmpty(Scale, 'emptyChartDistDesc')}{assessments.length > 0 && <div className="gap-legend">{distribution.map((item, index) => <span key={item.label}><i style={{ background: chartColors[index % chartColors.length] }} />{item.label}: {item.count}</span>)}</div>}</section>
      <section className="admin-card analytics-chart-card"><div className="admin-card-heading"><div><h2>{t('historicalTrends')}</h2><p>{t('reportCompletionTrend')} · %</p></div></div>{historical.length ? <div className="admin-chart"><ResponsiveContainer width="100%" height="100%"><AreaChart data={historical} margin={{ top: 10, right: 15, bottom: 4, left: 0 }}><CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} /><XAxis dataKey="period" tick={chartAxis} axisLine={{ stroke: 'var(--border)' }} tickLine={false} /><YAxis tick={chartAxis} axisLine={false} tickLine={false} unit="%" /><Tooltip contentStyle={chartTooltip} labelFormatter={(label) => historical.find((item) => item.period === label)?.cycle ?? label} /><defs><linearGradient id="grad-completion" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="var(--primary)" stopOpacity={0.35} /><stop offset="95%" stopColor="var(--primary)" stopOpacity={0.02} /></linearGradient></defs><Area type="monotone" dataKey="completion" name={t('completion')} stroke="var(--primary)" strokeWidth={2.5} fill="url(#grad-completion)" dot={{ r: 4, strokeWidth: 2, fill: "var(--card)" }} activeDot={{ r: 6 }} connectNulls /></AreaChart></ResponsiveContainer></div> : chartEmpty(TrendingUp, 'emptyChartTrendDesc')}</section>
      <section className="admin-card analytics-chart-card"><div className="admin-card-heading"><div><h2>{t('wageGapTrend')}</h2><p>{t('percent')} · {t('sampleDisclosure')}</p></div></div>{historical.filter((item) => item.gap !== null).length > 1 ? <div className="admin-chart"><ResponsiveContainer width="100%" height="100%"><AreaChart data={historical} margin={{ top: 10, right: 15, bottom: 4, left: 0 }}><CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} /><XAxis dataKey="period" tick={chartAxis} axisLine={{ stroke: 'var(--border)' }} tickLine={false} /><YAxis tick={chartAxis} axisLine={false} tickLine={false} unit="%" /><Tooltip contentStyle={chartTooltip} labelFormatter={(label) => historical.find((item) => item.period === label)?.cycle ?? label} /><defs><linearGradient id="grad-gap" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="var(--warning)" stopOpacity={0.35} /><stop offset="95%" stopColor="var(--warning)" stopOpacity={0.02} /></linearGradient></defs><Area type="monotone" dataKey="gap" name={t('wageGap')} stroke="var(--warning)" strokeWidth={2.5} fill="url(#grad-gap)" dot={{ r: 4, strokeWidth: 2, fill: "var(--card)" }} activeDot={{ r: 6 }} connectNulls /></AreaChart></ResponsiveContainer></div> : chartEmpty(TrendingUp, 'emptyChartGapTrendDesc')}</section>
      <section className="admin-card benchmark-table-card"><div className="admin-card-heading"><div><h2>{t('benchmarkComparison')}</h2><p>{t('sampleDisclosure')}</p></div></div>{benchmarks.length ? <div className="admin-table-scroll"><table className="admin-table"><thead><tr><SortableTh label={t('country')} sortKey="country" sort={benchmarkSort} onToggle={toggleBenchmark} /><SortableTh label={t('region')} sortKey="region" sort={benchmarkSort} onToggle={toggleBenchmark} /><SortableTh label={t('benchmark')} sortKey="benchmark" sort={benchmarkSort} onToggle={toggleBenchmark} /><SortableTh label={t('currency')} sortKey="currency" sort={benchmarkSort} onToggle={toggleBenchmark} /><SortableTh label={t('bench.effective')} sortKey="effective" sort={benchmarkSort} onToggle={toggleBenchmark} /></tr></thead><tbody>{sortedBenchmarks.map((item) => <tr key={item.id}><td><CountryLabel country={item.country} /></td><td>{item.region || t('bench.countryWide')}</td><td>{item.monthlyLivingWage.toLocaleString()}</td><td>{item.currency}</td><td>{item.effectiveFrom} {t('bench.periodTo')} {item.effectiveTo ?? t('bench.openEnded')}</td></tr>)}</tbody></table></div> : chartEmpty(Scale, 'emptyBenchmarkDesc')}</section>
      <section className="admin-card country-summary-card"><div className="admin-card-heading"><div><h2>{t('countrySummary')}</h2><p>{t('sampleDisclosure')}</p></div></div>{countrySummary.length ? <div className="admin-table-scroll"><table className="admin-table"><thead><tr><SortableTh label={t('country')} sortKey="country" sort={countrySort} onToggle={toggleCountry} /><SortableTh label={t('suppliers')} sortKey="suppliers" sort={countrySort} onToggle={toggleCountry} /><SortableTh label={t('facilities')} sortKey="facilities" sort={countrySort} onToggle={toggleCountry} /><SortableTh label={t('submittedReports')} sortKey="submitted" sort={countrySort} onToggle={toggleCountry} /><SortableTh label={t('completion')} sortKey="completion" sort={countrySort} onToggle={toggleCountry} /></tr></thead><tbody>{sortedCountries.map((item) => <tr key={item.country}><td><CountryLabel country={item.country} /></td><td>{item.suppliers}</td><td>{item.facilities}</td><td>{item.submitted} / {item.assignments}</td><td>{item.assignments ? Math.round((item.submitted / item.assignments) * 100) : 0}%</td></tr>)}</tbody></table></div> : chartEmpty(Globe2, 'emptyCountryDesc')}</section>
    </div>
  </div>;
}
