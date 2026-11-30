import { isReportComplete } from '../../../shared/utils/report-status';
import { useMemo, useState, type FormEvent } from 'react';
import { Activity, CalendarDays, CalendarPlus, CalendarRange, Eye, Factory, ListChecks, Plus, Search, SearchX, UsersRound } from 'lucide-react';
import { FilterSelect } from '../../../shared/components/FilterSelect';
import { SortableTh } from '../../../shared/components/SortableTh';
import { useSortable } from '../../../shared/hooks/use-sortable';
import { useTranslation } from 'react-i18next';
import { useSession } from '../../../app/providers/SessionProvider';
import { getRecords } from '../../../shared/services/records';
import type { ReportingCycle } from '../../../shared/types';
import { getCurrentCatalogue, listCatalogues } from '../../../shared/measures';
import { assignFacilities, canManage, createReportingCycle, getAdminScope } from '../services/admin-data.service';
import { canManageReportingCycles, getRolePermissions } from '../../../shared/utils/role-permissions';
import { AdminEmptyState, AdminModal, AdminPageHeader } from '../components/AdminPrimitives';
import { FieldError, useFieldValidation } from '../components/FieldError';
import { cycleSchema, assignmentSchema } from '../validation';
import '../i18n';
import '../admin-portal.css';
import { newestFirst } from '../../../shared/utils/record-order';

type CycleForm = { name: string; year: string; period: string; startDate: string; dueDate: string; status: 'open' | 'closed'; templateVersion: string; };
const emptyCycle = (): CycleForm => ({ name: '', year: String(new Date().getFullYear()), period: '', startDate: '', dueDate: '', status: 'open', templateVersion: getCurrentCatalogue().version });

export function AdminCyclesPage() {
  const { t } = useTranslation('admin');
  const { user } = useSession();
  const [revision, setRevision] = useState(0);
  const scope = useMemo(() => getAdminScope(user), [user, revision]);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [createOpen, setCreateOpen] = useState(false);
  const [assignOpen, setAssignOpen] = useState(false);
  const [detailsCycle, setDetailsCycle] = useState<ReportingCycle | null>(null);
  const [selectedCycleId, setSelectedCycleId] = useState('');
  const [selectedFacilities, setSelectedFacilities] = useState<string[]>([]);
  const [form, setForm] = useState<CycleForm>(emptyCycle);
  const [error, setError] = useState('');
  const fv = useFieldValidation(cycleSchema, form);
  const assignValues = useMemo(() => ({ cycleId: selectedCycleId, facilityIds: selectedFacilities }), [selectedCycleId, selectedFacilities]);
  const av = useFieldValidation(assignmentSchema, assignValues);
  const [notice, setNotice] = useState('');
  const editable = canManage(user, 'assign-cycles');
  // Cycles are shared by every partner: only organization staff create them (the server enforces this too).
  const canCreateCycles = canManageReportingCycles(user, user ? getRolePermissions(user.role) : []);
  const clearFilters = () => { setQuery(''); setStatus('all'); };
  const openCreateCycle = () => { setForm(emptyCycle()); setError(''); fv.reset(); setCreateOpen(true); };
  // Newest cycle first until a column is sorted.
  const filtered = newestFirst(scope.cycles).filter((cycle) => (!query.trim() || cycle.name.toLowerCase().includes(query.trim().toLowerCase()) || cycle.period.toLowerCase().includes(query.trim().toLowerCase())) && (status === 'all' || cycle.status === status)).sort((a, b) => b.startDate.localeCompare(a.startDate));
  const assignmentList = getRecords('reportingAssignments');
  const reportList = getRecords('wageReports');
  const cycleAssignments = (cycleId: string) => assignmentList.filter((assignment) => assignment.cycleId === cycleId && scope.facilities.some((facility) => facility.id === assignment.facilityId));
  const { sorted, sort, toggle: toggleSort } = useSortable(filtered, {
    name: (r) => r.name, period: (r) => `${r.year} ${r.period}`, start: (r) => r.startDate, due: (r) => r.dueDate, status: (r) => r.status,
    assigned: (r) => cycleAssignments(r.id).length,
    submitted: (r) => { const ids = new Set(cycleAssignments(r.id).map((a) => a.facilityId)); return reportList.filter((report) => report.cycleId === r.id && ids.has(report.facilityId) && isReportComplete(report.status)).length; },
  });
  const availableCycles = scope.cycles.filter((cycle) => cycle.status === 'open');
  const selectedCycle = availableCycles.find((cycle) => cycle.id === selectedCycleId);
  const existingFacilityIds = new Set(assignmentList.filter((assignment) => assignment.cycleId === selectedCycleId).map((assignment) => assignment.facilityId));

  const submitCycle = (event: FormEvent) => {
    event.preventDefault(); setError(''); setNotice('');
    if (!fv.check(event)) return;
    if (!user) { setError(t('required')); return; }
    const created = createReportingCycle(user, { name: form.name.trim(), year: Number(form.year), period: form.period.trim(), startDate: form.startDate, dueDate: form.dueDate, status: form.status, templateVersion: form.templateVersion });
    if (!created) { setError(t('browserStorageError')); return; }
    setCreateOpen(false); setForm(emptyCycle()); setRevision((value) => value + 1);
  };
  const openAssign = () => { setSelectedCycleId(availableCycles[0]?.id ?? ''); setSelectedFacilities([]); setNotice(''); setError(''); av.reset(); setAssignOpen(true); };
  const saveAssignments = () => {
    setError('');
    if (!av.check()) { document.querySelector<HTMLElement>(selectedCycleId ? '.admin-dialog [data-field="facilityIds"]' : '.admin-dialog select')?.focus(); return; }
    if (!user) { setError(t('required')); return; }
    const result = assignFacilities(user, selectedCycleId, selectedFacilities);
    setNotice(result.duplicates ? t('duplicateAssignments', { count: result.duplicates }) : t('assignmentsAdded', { count: result.added }));
    setRevision((value) => value + 1); setAssignOpen(false);
  };

  return <div className="admin-page"><AdminPageHeader title={t('cycleManagement')} subtitle={t('cycleManagementIntro')} action={editable ? <div className="admin-header-actions"><button className="admin-secondary-button" onClick={openAssign}><UsersRound size={15} />{t('assignFacilities')}</button>{canCreateCycles && <button className="admin-primary-button" onClick={openCreateCycle}><Plus size={16} />{t('createCycle')}</button>}</div> : undefined} />
    {notice && <p className="admin-toast" role="status">{notice}</p>}
    <section className="admin-card admin-list-card"><div className="admin-list-toolbar"><label className="admin-search"><Search size={16} /><span className="sr-only">{t('cycleName')}</span><input placeholder={t('cycleName')} value={query} onChange={(event) => setQuery(event.target.value)} /></label><FilterSelect label={t('cycleStatus')} icon={Activity} value={status} onChange={(event) => setStatus(event.target.value)}><option value="all">{t('allStatuses')}</option><option value="open">{t('open')}</option><option value="closed">{t('closed')}</option></FilterSelect></div>
      {filtered.length ? <div className="admin-table-scroll"><table className="admin-table"><thead><tr><SortableTh label={t('cycleName')} sortKey="name" sort={sort} onToggle={toggleSort} /><SortableTh label={t('period')} sortKey="period" sort={sort} onToggle={toggleSort} /><SortableTh label={t('startDate')} sortKey="start" sort={sort} onToggle={toggleSort} /><SortableTh label={t('dueDate')} sortKey="due" sort={sort} onToggle={toggleSort} /><SortableTh label={t('cycleStatus')} sortKey="status" sort={sort} onToggle={toggleSort} /><SortableTh label={t('assignedFacilities')} sortKey="assigned" sort={sort} onToggle={toggleSort} /><SortableTh label={t('submittedReports')} sortKey="submitted" sort={sort} onToggle={toggleSort} /><th>{t('action')}</th></tr></thead><tbody>{sorted.map((cycle) => { const assignments = cycleAssignments(cycle.id); const facilityIds = new Set(assignments.map((assignment) => assignment.facilityId)); const reports = reportList.filter((report) => report.cycleId === cycle.id && facilityIds.has(report.facilityId)); return <tr key={cycle.id}><td><span className="admin-entity-cell"><span className="admin-entity-icon"><CalendarDays size={15} /></span><span><strong>{cycle.name}</strong><small>{cycle.id}</small></span></span></td><td>{cycle.period} · {cycle.year}</td><td>{new Date(`${cycle.startDate}T00:00:00`).toLocaleDateString()}</td><td>{new Date(`${cycle.dueDate}T00:00:00`).toLocaleDateString()}</td><td><span className={`admin-status ${cycle.status}`}>{t(cycle.status)}</span></td><td>{assignments.length}</td><td>{reports.filter((report) => isReportComplete(report.status)).length} / {assignments.length}</td><td><button className="admin-icon-button" type="button" aria-label={t('viewDetails')} title={t('viewDetails')} onClick={() => setDetailsCycle(cycle)}><Eye size={15} /></button></td></tr>; })}</tbody></table></div> : (scope.cycles.length === 0 ? <AdminEmptyState icon={CalendarRange} text={t('noCyclesTitle')} description={t('emptyCyclesDesc')} action={canCreateCycles ? <button type="button" className="admin-primary-button" onClick={openCreateCycle}><Plus size={16} />{t('createCycle')}</button> : undefined} /> : <AdminEmptyState variant="search" icon={SearchX} title={t('noResultsTitle')} description={t('noResultsDesc')} action={<button type="button" className="admin-secondary-button" onClick={clearFilters}>{t('clearFilters')}</button>} />)}
    </section>
    {createOpen && <AdminModal icon={CalendarPlus} title={t('createCycle')} closeLabel={t('cancel')} onClose={() => setCreateOpen(false)}><form className="admin-form-grid" noValidate onSubmit={submitCycle}><label className="admin-form-wide"><span>{t('cycleName')}</span><input required {...fv.bind('name')} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /><FieldError name="name" message={fv.errors.name} t={t} /></label><label><span>{t('year')}</span><input required type="number" min="2000" max="2100" {...fv.bind('year')} value={form.year} onChange={(event) => setForm({ ...form, year: event.target.value })} /><FieldError name="year" message={fv.errors.year} t={t} /></label><label><span>{t('period')}</span><input required placeholder={t('periodPlaceholder')} {...fv.bind('period')} value={form.period} onChange={(event) => setForm({ ...form, period: event.target.value })} /><FieldError name="period" message={fv.errors.period} t={t} /></label><label><span>{t('startDate')}</span><input required type="date" {...fv.bind('startDate')} value={form.startDate} onChange={(event) => setForm({ ...form, startDate: event.target.value })} /><FieldError name="startDate" message={fv.errors.startDate} t={t} /></label><label><span>{t('dueDate')}</span><input required type="date" {...fv.bind('dueDate')} value={form.dueDate} onChange={(event) => setForm({ ...form, dueDate: event.target.value })} /><FieldError name="dueDate" message={fv.errors.dueDate} t={t} /></label><label><span>{t('cycleStatus')}</span><select value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value as 'open' | 'closed' })}><option value="open">{t('open')}</option><option value="closed">{t('closed')}</option></select></label><label className="admin-form-wide"><span>{t('quest.cycleField')}</span><select value={form.templateVersion} onChange={(event) => setForm({ ...form, templateVersion: event.target.value })}>{listCatalogues().map((item) => <option key={item.version} value={item.version}>{item.name ?? item.id} · {item.version}</option>)}</select><small className="field-hint">{t('quest.cycleHint')}</small></label>{error && <p className="admin-form-error">{error}</p>}<div className="admin-form-actions"><button type="button" className="admin-secondary-button" onClick={() => setCreateOpen(false)}>{t('cancel')}</button><button type="submit" className="admin-primary-button">{t('createCycle')}</button></div></form></AdminModal>}
    {assignOpen && <AdminModal icon={Factory} title={t('assignFacilities')} closeLabel={t('cancel')} onClose={() => setAssignOpen(false)} wide><div className="admin-assign-toolbar"><label><span>{t('selectCycle')}</span><FilterSelect label={t('selectCycle')} icon={CalendarRange} value={selectedCycleId} onChange={(event) => { setSelectedCycleId(event.target.value); setSelectedFacilities([]); }}><option value="">{t('selectCycle')}</option>{availableCycles.map((cycle) => <option value={cycle.id} key={cycle.id}>{cycle.name}</option>)}</FilterSelect></label><span>{t('selectFacilities')}</span></div><FieldError name="cycleId" message={av.errors.cycleId} t={t} />{selectedCycle ? <div className="admin-checklist" role="group" data-field="facilityIds" tabIndex={-1} aria-invalid={av.errors.facilityIds ? true : undefined} aria-describedby={av.errors.facilityIds ? 'err-facilityIds' : undefined}>{scope.facilities.some((facility) => facility.status === 'active') ? scope.facilities.filter((facility) => facility.status === 'active').map((facility) => <label className={existingFacilityIds.has(facility.id) ? 'already-assigned' : ''} key={facility.id}><input type="checkbox" checked={selectedFacilities.includes(facility.id)} onChange={(event) => setSelectedFacilities((current) => event.target.checked ? [...current, facility.id] : current.filter((id) => id !== facility.id))} /><span><strong>{facility.name}</strong><small>{facility.country} · {facility.region}{existingFacilityIds.has(facility.id) ? ` · ${t('assigned')}` : ''}</small></span></label>) : <AdminEmptyState variant="compact" icon={Factory} text={t('noActiveFacilities')} description={t('noActiveFacilitiesDesc')} />}</div> : <AdminEmptyState variant="compact" icon={CalendarRange} text={t('selectCycle')} description={t('selectCycleDesc')} />}<FieldError name="facilityIds" message={av.errors.facilityIds} t={t} />{error && <p className="admin-form-error">{error}</p>}<div className="admin-form-actions"><button className="admin-secondary-button" onClick={() => setAssignOpen(false)}>{t('cancel')}</button><button className="admin-primary-button" onClick={saveAssignments}>{t('assignFacilities')}</button></div></AdminModal>}
    {detailsCycle && <AdminModal icon={ListChecks} title={t('assignedFacilities')} closeLabel={t('cancel')} onClose={() => setDetailsCycle(null)} wide><div className="cycle-assignment-detail"><h3>{detailsCycle.name}</h3><p className="field-hint">{t('quest.cycleUses', { version: detailsCycle.templateVersion ?? '0.1.0' })}</p>{cycleAssignments(detailsCycle.id).length ? cycleAssignments(detailsCycle.id).map((assignment) => { const facility = scope.facilities.find((item) => item.id === assignment.facilityId); const report = reportList.find((item) => item.assignmentId === assignment.id); return <div className="cycle-assignment-row" key={assignment.id}><span><strong>{facility?.name ?? assignment.facilityId}</strong><small>{facility?.country} · {facility?.region}</small></span><span className={`admin-status ${report?.status ?? 'not-started'}`}>{t(report?.status ?? 'not-started')}</span></div>; }) : <AdminEmptyState variant="compact" icon={UsersRound} text={t('noAssignments')} description={t('noAssignmentsDesc')} />}</div></AdminModal>}
  </div>;
}
