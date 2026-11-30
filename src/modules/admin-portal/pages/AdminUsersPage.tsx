import { useMemo, useState, type FormEvent } from 'react';
import { Activity, Factory, Search, SearchX, ShieldCheck, UserCog, UserPlus, UserRound, UserRoundPlus, Users } from 'lucide-react';
import { FilterByLabel, FilterSelect } from '../../../shared/components/FilterSelect';
import { SortableTh } from '../../../shared/components/SortableTh';
import { useSortable } from '../../../shared/hooks/use-sortable';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { useSession } from '../../../app/providers/SessionProvider';
import { getRecords } from '../../../shared/services/records';
import type { User, UserRole } from '../../../shared/types';
import { accessibleUserScope, canManage, createUser, getAdminScope, readableRoleOptions, updateUser } from '../services/admin-data.service';
import { AdminEmptyState, AdminModal, AdminPageHeader } from '../components/AdminPrimitives';
import { FieldError, useFieldValidation } from '../components/FieldError';
import { userSchema } from '../validation';
import '../i18n';
import '../admin-portal.css';
import { newestFirst } from '../../../shared/utils/record-order';

interface UserForm { name: string; email: string; role: UserRole; partnerId: string; supplierId: string; facilityIds: string[]; active: boolean; }

export function AdminUsersPage() {
  const { t } = useTranslation('admin');
  const { user: actor } = useSession();
  const [revision, setRevision] = useState(0);
  const scope = useMemo(() => getAdminScope(actor), [actor, revision]);
  const [query, setQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [activeFilter, setActiveFilter] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [selected, setSelected] = useState<User | null>(null);
  const [error, setError] = useState('');
  const roles = actor ? readableRoleOptions(actor) : [];
  const partners = getRecords('partners').filter((partner) => !actor?.partnerId || actor.partnerId === partner.id);
  const suppliers = scope.suppliers;
  const visibleUsers = getRecords('users').filter((item) => actor && accessibleUserScope(actor, item));
  // Newest user first until a column is sorted.
  const filtered = newestFirst(visibleUsers).filter((item) => (!query || `${item.name} ${item.email}`.toLowerCase().includes(query.toLowerCase())) && (roleFilter === 'all' || item.role === roleFilter) && (activeFilter === 'all' || (activeFilter === 'active') === (item.active !== false)));
  const roleLabel = (role: string) => t(`roleNames.${role}`);
  const { sorted, sort, toggle: toggleSort } = useSortable(filtered, {
    name: (r) => r.name, email: (r) => r.email, role: (r) => roleLabel(r.role),
    supplier: (r) => suppliers.find((item) => item.id === r.supplierId)?.name ?? (r.partnerId ? partners.find((item) => item.id === r.partnerId)?.name : undefined),
    scope: (r) => r.permittedFacilityIds.length, status: (r) => (r.active === false ? 'inactive' : 'active'),
  });
  const canEdit = canManage(actor, 'manage-users');
  const clearFilters = () => { setQuery(''); setRoleFilter('all'); setActiveFilter('all'); };
  const initialRole = roles[0] ?? 'supplier-user';
  const [form, setForm] = useState<UserForm>({ name: '', email: '', role: initialRole, partnerId: actor?.partnerId ?? partners[0]?.id ?? '', supplierId: suppliers[0]?.id ?? '', facilityIds: [], active: true });
  const duplicateEmail = (v: UserForm) => visibleUsers.some((candidate) => candidate.email.toLowerCase() === v.email.trim().toLowerCase() && candidate.id !== selected?.id) ? { email: 'duplicateEmail' } : ({} as Record<string, string>);
  const fv = useFieldValidation(userSchema, form, duplicateEmail);
  const scopedFacilities = scope.facilities.filter((facility) => !form.supplierId || facility.supplierId === form.supplierId);

  const openCreate = () => { setSelected(null); setForm({ name: '', email: '', role: initialRole, partnerId: actor?.partnerId ?? partners[0]?.id ?? '', supplierId: suppliers[0]?.id ?? '', facilityIds: [], active: true }); setError(''); fv.reset(); setModalOpen(true); };
  const openEdit = (record: User) => { setSelected(record); setForm({ name: record.name, email: record.email, role: record.role, partnerId: record.partnerId ?? actor?.partnerId ?? '', supplierId: record.supplierId ?? suppliers[0]?.id ?? '', facilityIds: record.permittedFacilityIds, active: record.active !== false }); setError(''); fv.reset(); setModalOpen(true); };
  const submit = (event: FormEvent) => {
    event.preventDefault(); setError('');
    setError('');
    if (!fv.check(event)) return;
    if (!actor) { setError(t('required')); return; }
    if (visibleUsers.some((candidate) => candidate.email.toLowerCase() === form.email.trim().toLowerCase() && candidate.id !== selected?.id)) { setError(t('duplicateEmail')); return; }
    const supplier = suppliers.find((item) => item.id === form.supplierId);
    const partner = partners.find((item) => item.id === form.partnerId) ?? (supplier ? getRecords('partners').find((item) => item.id === supplier.partnerId) : undefined);
    const supplierRole = form.role.startsWith('supplier');
    if (supplierRole && !supplier) { setError(t('selectSupplier')); return; }
    const values: Omit<User, 'id'> = {
      name: form.name.trim(), email: form.email.trim(), role: form.role,
      organizationId: supplier?.organizationId ?? partner?.organizationId ?? actor.organizationId,
      ...(supplierRole && supplier ? { supplierId: supplier.id, partnerId: supplier.partnerId } : form.role === 'partner-admin' && partner ? { partnerId: partner.id } : {}),
      permittedFacilityIds: form.facilityIds.filter((id) => scopedFacilities.some((facility) => facility.id === id)), active: form.active,
    };
    const saved = selected ? updateUser(actor, { ...selected, ...values }) : createUser(actor, values);
    if (!saved) { setError(t('browserStorageError')); return; }
    setModalOpen(false); setSelected(null); setRevision((value) => value + 1);
  };

  const toggleActive = (record: User) => {
    if (!actor || !canEdit) return;
    updateUser(actor, { ...record, active: record.active === false });
    setRevision((value) => value + 1);
  };

  return <div className="admin-page"><AdminPageHeader title={t('userManagement')} subtitle={t('userManagementIntro')} action={canEdit ? <div className="admin-header-actions"><Link className="admin-secondary-button" to="/admin/roles">{t('roles')}</Link><button className="admin-primary-button" onClick={openCreate}><UserRoundPlus size={16} />{t('addUser')}</button></div> : undefined} />
    <section className="admin-card admin-list-card"><div className="admin-list-toolbar"><label className="admin-search"><Search size={16} /><span className="sr-only">{t('searchUsers')}</span><input placeholder={t('searchUsers')} value={query} onChange={(event) => setQuery(event.target.value)} /></label><FilterByLabel>{t('filter')}</FilterByLabel><FilterSelect label={t('role')} icon={ShieldCheck} value={roleFilter} onChange={(event) => setRoleFilter(event.target.value)}><option value="all">{t('allRoles')}</option>{roles.map((role) => <option key={role} value={role}>{t(`roleNames.${role}`)}</option>)}</FilterSelect><FilterSelect label={t('accountStatus')} icon={Activity} value={activeFilter} onChange={(event) => setActiveFilter(event.target.value)}><option value="all">{t('allStatuses')}</option><option value="active">{t('active')}</option><option value="inactive">{t('inactive')}</option></FilterSelect></div>
      {filtered.length ? <div className="admin-table-scroll"><table className="admin-table"><thead><tr><SortableTh label={t('fullName')} sortKey="name" sort={sort} onToggle={toggleSort} /><SortableTh label={t('email')} sortKey="email" sort={sort} onToggle={toggleSort} /><SortableTh label={t('role')} sortKey="role" sort={sort} onToggle={toggleSort} /><SortableTh label={t('supplier')} sortKey="supplier" sort={sort} onToggle={toggleSort} /><SortableTh label={t('facilitiesScope')} sortKey="scope" sort={sort} onToggle={toggleSort} /><SortableTh label={t('accountStatus')} sortKey="status" sort={sort} onToggle={toggleSort} /><th>{t('action')}</th></tr></thead><tbody>{sorted.map((record) => { const supplier = suppliers.find((item) => item.id === record.supplierId); return <tr key={record.id}><td><span className="admin-entity-cell"><span className="admin-entity-icon"><UserRound size={15} /></span><span><strong>{record.name}</strong><small>{record.id}</small></span></span></td><td>{record.email}</td><td>{t(`roleNames.${record.role}`)}</td><td>{supplier?.name ?? (record.partnerId ? partners.find((item) => item.id === record.partnerId)?.name : '—')}</td><td>{record.role === 'supplier-admin' ? t('allFacilities') : record.permittedFacilityIds.length || '—'}</td><td><span className={`admin-status ${record.active === false ? 'inactive' : 'active'}`}>{t(record.active === false ? 'inactive' : 'active')}</span></td><td><div className="admin-row-actions">{canEdit && <><button type="button" title={t('editUser')} aria-label={t('editUser')} onClick={() => openEdit(record)}>{t('edit')}</button><button type="button" onClick={() => toggleActive(record)}>{t(record.active === false ? 'activate' : 'deactivate')}</button></>}</div></td></tr>; })}</tbody></table></div> : (visibleUsers.length === 0 ? <AdminEmptyState icon={Users} text={t('noUsers')} description={t('emptyUsersDesc')} action={canEdit ? <button type="button" className="admin-primary-button" onClick={openCreate}><UserRoundPlus size={16} />{t('addUser')}</button> : undefined} /> : <AdminEmptyState variant="search" icon={SearchX} title={t('noResultsTitle')} description={t('noResultsDesc')} action={<button type="button" className="admin-secondary-button" onClick={clearFilters}>{t('clearFilters')}</button>} />)}</section>
    {modalOpen && <AdminModal icon={selected ? UserCog : UserPlus} title={t(selected ? 'editUser' : 'addUser')} closeLabel={t('cancel')} onClose={() => setModalOpen(false)} wide><form className="admin-form-grid" noValidate onSubmit={submit}><label><span>{t('fullName')}</span><input required {...fv.bind('name')} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /><FieldError name="name" message={fv.errors.name} t={t} /></label><label><span>{t('email')}</span><input required type="email" {...fv.bind('email')} value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /><FieldError name="email" message={fv.errors.email} t={t} /></label><label><span>{t('role')}</span><select required {...fv.bind('role')} value={form.role} onChange={(event) => setForm({ ...form, role: event.target.value as UserRole })}>{roles.map((role) => <option key={role} value={role}>{t(`roleNames.${role}`)}</option>)}</select><FieldError name="role" message={fv.errors.role} t={t} /></label>{form.role === 'partner-admin' && <label><span>{t('partner')}</span><select value={form.partnerId} onChange={(event) => setForm({ ...form, partnerId: event.target.value })}>{partners.map((partner) => <option key={partner.id} value={partner.id}>{partner.name}</option>)}</select></label>}{form.role.startsWith('supplier') && <label><span>{t('supplier')}</span><select value={form.supplierId} onChange={(event) => { const supplierId = event.target.value; setForm({ ...form, supplierId, facilityIds: [] }); }}><option value="">{t('selectSupplier')}</option>{suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}</select></label>}<fieldset className="admin-facility-scope admin-form-wide"><legend>{t('facilitiesScope')}</legend>{scopedFacilities.length ? scopedFacilities.map((facility) => <label key={facility.id}><input type="checkbox" checked={form.facilityIds.includes(facility.id)} onChange={(event) => setForm((current) => ({ ...current, facilityIds: event.target.checked ? [...current.facilityIds, facility.id] : current.facilityIds.filter((id) => id !== facility.id) }))} /><span>{facility.name}<small>{facility.country} · {facility.region}</small></span></label>) : <AdminEmptyState variant="compact" icon={Factory} text={t('noFacilityScope')} description={t('noFacilityScopeDesc')} />}</fieldset><label className="admin-check-field"><input type="checkbox" checked={form.active} onChange={(event) => setForm({ ...form, active: event.target.checked })} /><span>{t('active')}</span></label>{error && <p className="admin-form-error">{error}</p>}<div className="admin-form-actions"><button type="button" className="admin-secondary-button" onClick={() => setModalOpen(false)}>{t('cancel')}</button><button className="admin-primary-button" type="submit">{t(selected ? 'save' : 'addUser')}</button></div></form></AdminModal>}
  </div>;
}
