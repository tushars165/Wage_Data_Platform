import { useMemo, useState, type FormEvent } from 'react';
import { Activity, Building2, Eye, Factory, Pencil, Plus, Search, SearchX } from 'lucide-react';
import { FilterByLabel, FilterSelect } from '../../../shared/components/FilterSelect';
import { SortableTh } from '../../../shared/components/SortableTh';
import { useSortable } from '../../../shared/hooks/use-sortable';
import { useTranslation } from 'react-i18next';
import { useSession } from '../../../app/providers/SessionProvider';
import type { Facility } from '../../../shared/types';
import { canManage, createFacility, getAdminScope, getContactDetails, updateFacility, type ContactDetails } from '../services/admin-data.service';
import { AdminEmptyState, AdminModal, AdminPageHeader } from '../components/AdminPrimitives';
import { FieldError, useFieldValidation } from '../components/FieldError';
import { facilitySchema } from '../validation';
import { CountryLabel, CountrySelect } from '../../../shared/components/CountrySelect';
import { PhoneField } from '../../../shared/components/PhoneField';
import { CountryFilter } from '../../../shared/components/CountryFilter';
import '../i18n';
import '../admin-portal.css';
import { newestFirst } from '../../../shared/utils/record-order';

type FacilityForm = { name: string; supplierId: string; country: string; region: string; address: string; status: 'active' | 'inactive'; contactName: string; email: string; phone: string; };
const emptyFacilityForm = (supplierId = ''): FacilityForm => ({ name: '', supplierId, country: '', region: '', address: '', status: 'active', contactName: '', email: '', phone: '' });

export function AdminFacilitiesPage() {
  const { t } = useTranslation('admin');
  const { user } = useSession();
  const [revision, setRevision] = useState(0);
  const scope = useMemo(() => getAdminScope(user), [user, revision]);
  const suppliers = scope.suppliers;
  const [query, setQuery] = useState('');
  const [supplierId, setSupplierId] = useState('all');
  const [country, setCountry] = useState('all');
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Facility | null>(null);
  const [mode, setMode] = useState<'create' | 'edit' | 'detail' | null>(null);
  const [form, setForm] = useState<FacilityForm>(emptyFacilityForm(suppliers[0]?.id));
  const [error, setError] = useState('');
  const fv = useFieldValidation(facilitySchema, form);
  const pageSize = 10;
  const supplierMap = new Map(suppliers.map((supplier) => [supplier.id, supplier]));
  const countries = [...new Set(scope.facilities.map((facility) => facility.country))].sort();
  // Newest facility first until a column is sorted.
  const filtered = newestFirst(scope.facilities).filter((facility) => {
    const supplier = supplierMap.get(facility.supplierId);
    const term = query.trim().toLowerCase();
    return (!term || `${facility.name} ${facility.country} ${facility.region} ${facility.address} ${supplier?.name ?? ''}`.toLowerCase().includes(term)) &&
      (supplierId === 'all' || facility.supplierId === supplierId) && (country === 'all' || facility.country === country) && (status === 'all' || facility.status === status);
  });
  const { sorted, sort, toggle } = useSortable(filtered, {
    name: (r) => r.name, supplier: (r) => supplierMap.get(r.supplierId)?.name ?? r.supplierId, country: (r) => r.country, region: (r) => r.region,
    address: (r) => r.address, status: (r) => r.status,
  });
  const toggleSort = (key: string) => { toggle(key); setPage(1); };
  const pageCount = Math.max(1, Math.ceil(sorted.length / pageSize));
  const visible = sorted.slice((page - 1) * pageSize, page * pageSize);
  const editable = canManage(user, 'manage-facilities');
  const clearFilters = () => { setQuery(''); setSupplierId('all'); setCountry('all'); setStatus('all'); setPage(1); };

  const openCreate = () => { setSelected(null); setForm(emptyFacilityForm(suppliers[0]?.id)); setError(''); fv.reset(); setMode('create'); };
  const openEdit = (facility: Facility) => { setSelected(facility); setForm({ ...facility, ...getContactDetails('facilities', facility.id) }); setError(''); fv.reset(); setMode('edit'); };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setError('');
    if (!fv.check(event)) return;
    if (!user) { setError(t('required')); return; }
    const values = { supplierId: form.supplierId, name: form.name.trim(), country: form.country.trim(), region: form.region.trim(), address: form.address.trim(), status: form.status };
    const contact: ContactDetails = { contactName: form.contactName.trim(), email: form.email.trim(), phone: form.phone.trim() };
    const saved = selected ? updateFacility(user, { ...selected, ...values }, contact) : createFacility(user, values, contact);
    if (!saved) { setError(t('browserStorageError')); return; }
    setMode(null); setSelected(null); setRevision((value) => value + 1); setPage(1);
  };

  return <div className="admin-page"><AdminPageHeader title={t('facilityManagement')} subtitle={t('facilityManagementIntro')} action={editable ? <button className="admin-primary-button" onClick={openCreate}><Plus size={16} />{t('addFacility')}</button> : undefined} />
    <section className="admin-card admin-list-card"><div className="admin-list-toolbar"><label className="admin-search"><Search size={16} /><span className="sr-only">{t('searchFacilities')}</span><input value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} placeholder={t('searchFacilities')} /></label><FilterByLabel>{t('filter')}</FilterByLabel><FilterSelect label={t('supplier')} icon={Building2} value={supplierId} onChange={(event) => { setSupplierId(event.target.value); setPage(1); }}><option value="all">{t('allSuppliers')}</option>{suppliers.map((supplier) => <option value={supplier.id} key={supplier.id}>{supplier.name}</option>)}</FilterSelect><CountryFilter label={t('countryFilter')} value={country} onChange={(next) => { setCountry(next); setPage(1); }} options={countries} allLabel={t('allCountries')} /><FilterSelect label={t('accountStatus')} icon={Activity} value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}><option value="all">{t('allStatuses')}</option><option value="active">{t('active')}</option><option value="inactive">{t('inactive')}</option></FilterSelect></div>
      {visible.length === 0 ? (scope.facilities.length === 0 ? <AdminEmptyState icon={Factory} text={t('noFacilities')} description={t('emptyFacilitiesDesc')} action={editable ? <button type="button" className="admin-primary-button" onClick={openCreate}><Plus size={16} />{t('addFacility')}</button> : undefined} /> : <AdminEmptyState variant="search" icon={SearchX} title={t('noResultsTitle')} description={t('noResultsDesc')} action={<button type="button" className="admin-secondary-button" onClick={clearFilters}>{t('clearFilters')}</button>} />) : <div className="admin-table-scroll"><table className="admin-table"><thead><tr><SortableTh label={t('facilityName')} sortKey="name" sort={sort} onToggle={toggleSort} /><SortableTh label={t('supplier')} sortKey="supplier" sort={sort} onToggle={toggleSort} /><SortableTh label={t('country')} sortKey="country" sort={sort} onToggle={toggleSort} /><SortableTh label={t('region')} sortKey="region" sort={sort} onToggle={toggleSort} /><SortableTh label={t('address')} sortKey="address" sort={sort} onToggle={toggleSort} /><SortableTh label={t('accountStatus')} sortKey="status" sort={sort} onToggle={toggleSort} /><th>{t('action')}</th></tr></thead><tbody>{visible.map((facility) => <tr key={facility.id}><td><span className="admin-entity-cell"><span className="admin-entity-icon"><Factory size={15} /></span><span><strong>{facility.name}</strong><small>{facility.id}</small></span></span></td><td>{supplierMap.get(facility.supplierId)?.name ?? facility.supplierId}</td><td><CountryLabel country={facility.country} /></td><td>{facility.region}</td><td className="admin-truncate">{facility.address || '—'}</td><td><span className={`admin-status ${facility.status}`}>{t(facility.status)}</span></td><td><div className="admin-row-actions"><button type="button" title={t('viewDetails')} aria-label={t('viewDetails')} onClick={() => { setSelected(facility); setMode('detail'); }}><Eye size={15} /></button>{editable && <button type="button" title={t('edit')} aria-label={t('edit')} onClick={() => openEdit(facility)}><Pencil size={15} /></button>}</div></td></tr>)}</tbody></table></div>}
      <div className="admin-pagination"><span>{t('page', { current: page, total: pageCount })} · {filtered.length}</span><div><button type="button" disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>{t('previous')}</button><button type="button" disabled={page >= pageCount} onClick={() => setPage((value) => Math.min(pageCount, value + 1))}>{t('next')}</button></div></div>
    </section>
    {mode === 'create' || mode === 'edit' ? <AdminModal icon={Factory} title={t(mode === 'create' ? 'addFacility' : 'editFacility')} closeLabel={t('cancel')} onClose={() => setMode(null)}><form className="admin-form-grid" noValidate onSubmit={submit}><label><span>{t('facilityName')}</span><input required maxLength={80} {...fv.bind('name')} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /><FieldError name="name" message={fv.errors.name} t={t} /></label><label><span>{t('supplier')}</span><select required {...fv.bind('supplierId')} value={form.supplierId} onChange={(event) => setForm({ ...form, supplierId: event.target.value })}>{suppliers.map((supplier) => <option value={supplier.id} key={supplier.id}>{supplier.name}</option>)}</select><FieldError name="supplierId" message={fv.errors.supplierId} t={t} /></label><label><span>{t('country')}</span><CountrySelect {...fv.bind('country')} value={form.country} onChange={(country) => setForm({ ...form, country })} /><FieldError name="country" message={fv.errors.country} t={t} /></label><label><span>{t('region')}</span><input required maxLength={80} {...fv.bind('region')} value={form.region} onChange={(event) => setForm({ ...form, region: event.target.value })} /><FieldError name="region" message={fv.errors.region} t={t} /></label><label className="admin-form-wide"><span>{t('address')}</span><input maxLength={160} {...fv.bind('address')} value={form.address} onChange={(event) => setForm({ ...form, address: event.target.value })} /><FieldError name="address" message={fv.errors.address} t={t} /></label><label><span>{t('accountStatus')}</span><select value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value as 'active' | 'inactive' })}><option value="active">{t('active')}</option><option value="inactive">{t('inactive')}</option></select></label><label><span>{t('contactName')}</span><input maxLength={80} {...fv.bind('contactName')} value={form.contactName} onChange={(event) => setForm({ ...form, contactName: event.target.value })} /><FieldError name="contactName" message={fv.errors.contactName} t={t} /></label><label><span>{t('contactEmail')}</span><input type="email" maxLength={120} autoComplete="off" {...fv.bind('email')} value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /><FieldError name="email" message={fv.errors.email} t={t} /></label><label htmlFor="facility-phone"><span>{t('phone')}</span><PhoneField id="facility-phone" {...fv.bind('phone')} value={form.phone} onChange={(phone) => setForm({ ...form, phone })} /><FieldError name="phone" message={fv.errors.phone} t={t} /></label>{error && <p className="admin-form-error">{error}</p>}<div className="admin-form-actions"><button type="button" className="admin-secondary-button" onClick={() => setMode(null)}>{t('cancel')}</button><button className="admin-primary-button" type="submit">{t(mode === 'create' ? 'create' : 'save')}</button></div></form></AdminModal> : null}
    {mode === 'detail' && selected && <AdminModal icon={Factory} title={t('facilityDetails')} closeLabel={t('cancel')} onClose={() => setMode(null)}><div className="admin-detail-grid"><span>{t('facilityName')}</span><strong>{selected.name}</strong><span>{t('supplier')}</span><strong>{supplierMap.get(selected.supplierId)?.name ?? selected.supplierId}</strong><span>{t('country')}</span><strong><CountryLabel country={selected.country} /></strong><span>{t('region')}</span><strong>{selected.region}</strong><span>{t('address')}</span><strong>{selected.address || '—'}</strong><span>{t('contactName')}</span><strong>{getContactDetails('facilities', selected.id).contactName || '—'}</strong><span>{t('contactEmail')}</span><strong>{getContactDetails('facilities', selected.id).email || '—'}</strong><span>{t('phone')}</span><strong>{getContactDetails('facilities', selected.id).phone || '—'}</strong></div></AdminModal>}
  </div>;
}
