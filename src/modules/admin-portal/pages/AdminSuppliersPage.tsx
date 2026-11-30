import { useMemo, useState, type FormEvent } from 'react';
import { Activity, Building2, Eye, Handshake, Network, Pencil, Plus, Search, SearchX } from 'lucide-react';
import { FilterByLabel, FilterSelect } from '../../../shared/components/FilterSelect';
import { SortableTh } from '../../../shared/components/SortableTh';
import { useSortable } from '../../../shared/hooks/use-sortable';
import { useTranslation } from 'react-i18next';
import { useSession } from '../../../app/providers/SessionProvider';
import { getRecords } from '../../../shared/services/records';
import type { OperatingModel, Supplier } from '../../../shared/types';
import { canManage, createSupplier, getAdminScope, getContactDetails, updateSupplier, type ContactDetails } from '../services/admin-data.service';
import { AdminEmptyState, AdminModal, AdminPageHeader } from '../components/AdminPrimitives';
import { FieldError, useFieldValidation } from '../components/FieldError';
import { supplierSchema } from '../validation';
import { CountryLabel, CountrySelect } from '../../../shared/components/CountrySelect';
import { PhoneField } from '../../../shared/components/PhoneField';
import { CountryFilter } from '../../../shared/components/CountryFilter';
import '../i18n';
import '../admin-portal.css';
import { newestFirst } from '../../../shared/utils/record-order';

type FormState = { name: string; country: string; partnerId: string; operatingModel: OperatingModel; status: 'active' | 'inactive'; contactName: string; email: string; phone: string; };
const blankForm = (partnerId = ''): FormState => ({ name: '', country: '', partnerId, operatingModel: 'partner-managed', status: 'active', contactName: '', email: '', phone: '' });

export function AdminSuppliersPage() {
  const { t } = useTranslation('admin');
  const { user } = useSession();
  const [revision, setRevision] = useState(0);
  const scope = useMemo(() => getAdminScope(user), [user, revision]);
  const [query, setQuery] = useState('');
  const [partnerId, setPartnerId] = useState('all');
  const [country, setCountry] = useState('all');
  const [operatingModel, setOperatingModel] = useState('all');
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Supplier | null>(null);
  const [mode, setMode] = useState<'create' | 'edit' | 'detail' | null>(null);
  const [form, setForm] = useState<FormState>(blankForm());
  const [error, setError] = useState('');
  const fv = useFieldValidation(supplierSchema, form);
  const pageSize = 8;
  const partners = getRecords('partners').filter((partner) => !user?.partnerId || partner.id === user.partnerId);
  const partnerMap = new Map(getRecords('partners').map((partner) => [partner.id, partner.name]));
  const countries = [...new Set(scope.suppliers.map((supplier) => supplier.country))].sort();
  // Newest supplier first until a column is sorted.
  const filtered = newestFirst(scope.suppliers).filter((supplier) => {
    const term = query.trim().toLowerCase();
    return (!term || `${supplier.name} ${supplier.country} ${partnerMap.get(supplier.partnerId) ?? ''}`.toLowerCase().includes(term)) &&
      (partnerId === 'all' || supplier.partnerId === partnerId) && (country === 'all' || supplier.country === country) &&
      (operatingModel === 'all' || supplier.operatingModel === operatingModel) && (status === 'all' || supplier.status === status);
  });
  const { sorted, sort, toggle } = useSortable(filtered, {
    name: (r) => r.name, country: (r) => r.country, partner: (r) => partnerMap.get(r.partnerId) ?? r.partnerId, model: (r) => r.operatingModel,
    status: (r) => r.status, contact: (r) => getContactDetails('suppliers', r.id).contactName,
  });
  const toggleSort = (key: string) => { toggle(key); setPage(1); };
  const pageCount = Math.max(1, Math.ceil(sorted.length / pageSize));
  const visible = sorted.slice((page - 1) * pageSize, page * pageSize);
  const editable = canManage(user, 'manage-suppliers');
  const clearFilters = () => { setQuery(''); setPartnerId('all'); setCountry('all'); setOperatingModel('all'); setStatus('all'); setPage(1); };

  const openCreate = () => { setSelected(null); setForm(blankForm(user?.partnerId ?? partners[0]?.id ?? '')); setError(''); fv.reset(); setMode('create'); };
  const openEdit = (supplier: Supplier) => { const contact = getContactDetails('suppliers', supplier.id); setSelected(supplier); setForm({ ...supplier, ...contact }); setError(''); fv.reset(); setMode('edit'); };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setError('');
    if (!fv.check(event)) return;
    if (!user) { setError(t('required')); return; }
    const partner = getRecords('partners').find((item) => item.id === form.partnerId);
    if (!partner) { setError(t('required')); return; }
    const values = { name: form.name.trim(), country: form.country.trim(), partnerId: form.partnerId, organizationId: partner.organizationId, operatingModel: form.operatingModel, status: form.status };
    const contact: ContactDetails = { contactName: form.contactName.trim(), email: form.email.trim(), phone: form.phone.trim() };
    const saved = selected ? updateSupplier(user, { ...selected, ...values }, contact) : createSupplier(user, values, contact);
    if (!saved) { setError(t('browserStorageError')); return; }
    setMode(null); setSelected(null); setRevision((value) => value + 1); setPage(1);
  };

  return <div className="admin-page"><AdminPageHeader title={t('supplierManagement')} subtitle={t('supplierManagementIntro')} action={editable ? <button className="admin-primary-button" onClick={openCreate}><Plus size={16} />{t('addSupplier')}</button> : undefined} />
    <section className="admin-card admin-list-card"><div className="admin-list-toolbar"><label className="admin-search"><Search size={16} /><span className="sr-only">{t('searchSuppliers')}</span><input value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} placeholder={t('searchSuppliers')} /></label><FilterByLabel>{t('filter')}</FilterByLabel><FilterSelect label={t('partnerFilter')} icon={Handshake} value={partnerId} onChange={(event) => { setPartnerId(event.target.value); setPage(1); }}><option value="all">{t('allPartners')}</option>{partners.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</FilterSelect><CountryFilter label={t('countryFilter')} value={country} onChange={(next) => { setCountry(next); setPage(1); }} options={countries} allLabel={t('allCountries')} /><FilterSelect label={t('modelFilter')} icon={Network} value={operatingModel} onChange={(event) => { setOperatingModel(event.target.value); setPage(1); }}><option value="all">{t('allModels')}</option><option value="partner-managed">{t('partnerManaged')}</option><option value="organization-managed">{t('organizationManaged')}</option></FilterSelect><FilterSelect label={t('accountStatus')} icon={Activity} value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}><option value="all">{t('allStatuses')}</option><option value="active">{t('active')}</option><option value="inactive">{t('inactive')}</option></FilterSelect></div>
      {visible.length === 0 ? (scope.suppliers.length === 0 ? <AdminEmptyState icon={Building2} text={t('noSuppliers')} description={t('emptySuppliersDesc')} action={editable ? <button type="button" className="admin-primary-button" onClick={openCreate}><Plus size={16} />{t('addSupplier')}</button> : undefined} /> : <AdminEmptyState variant="search" icon={SearchX} title={t('noResultsTitle')} description={t('noResultsDesc')} action={<button type="button" className="admin-secondary-button" onClick={clearFilters}>{t('clearFilters')}</button>} />) : <div className="admin-table-scroll"><table className="admin-table"><thead><tr><SortableTh label={t('supplierName')} sortKey="name" sort={sort} onToggle={toggleSort} /><SortableTh label={t('country')} sortKey="country" sort={sort} onToggle={toggleSort} /><SortableTh label={t('partner')} sortKey="partner" sort={sort} onToggle={toggleSort} /><SortableTh label={t('operatingModelLabel')} sortKey="model" sort={sort} onToggle={toggleSort} /><SortableTh label={t('accountStatus')} sortKey="status" sort={sort} onToggle={toggleSort} /><SortableTh label={t('contactName')} sortKey="contact" sort={sort} onToggle={toggleSort} /><th>{t('action')}</th></tr></thead><tbody>{visible.map((supplier) => <tr key={supplier.id}><td><span className="admin-entity-cell"><span className="admin-entity-icon"><Building2 size={15} /></span><span><strong>{supplier.name}</strong><small>{supplier.id}</small></span></span></td><td><CountryLabel country={supplier.country} /></td><td>{partnerMap.get(supplier.partnerId) ?? supplier.partnerId}</td><td><span className="admin-context-chip">{t(supplier.operatingModel === 'partner-managed' ? 'partnerManaged' : 'organizationManaged')}</span></td><td><span className={`admin-status ${supplier.status}`}>{t(supplier.status)}</span></td><td>{getContactDetails('suppliers', supplier.id).contactName || '—'}</td><td><div className="admin-row-actions"><button type="button" title={t('viewDetails')} aria-label={t('viewDetails')} onClick={() => { setSelected(supplier); setMode('detail'); }}><Eye size={15} /></button>{editable && <button type="button" title={t('edit')} aria-label={t('edit')} onClick={() => openEdit(supplier)}><Pencil size={15} /></button>}</div></td></tr>)}</tbody></table></div>}
      <div className="admin-pagination"><span>{t('page', { current: page, total: pageCount })} · {filtered.length}</span><div><button type="button" disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>{t('previous')}</button><button type="button" disabled={page >= pageCount} onClick={() => setPage((value) => Math.min(pageCount, value + 1))}>{t('next')}</button></div></div>
    </section>
    {mode === 'create' || mode === 'edit' ? <AdminModal icon={Building2} title={t(mode === 'create' ? 'addSupplier' : 'editSupplier')} closeLabel={t('cancel')} onClose={() => setMode(null)}><form className="admin-form-grid" noValidate onSubmit={submit}><label><span>{t('supplierName')}</span><input required maxLength={80} {...fv.bind('name')} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /><FieldError name="name" message={fv.errors.name} t={t} /></label><label><span>{t('country')}</span><CountrySelect {...fv.bind('country')} value={form.country} onChange={(country) => setForm({ ...form, country })} /><FieldError name="country" message={fv.errors.country} t={t} /></label><label><span>{t('partner')}</span><select required {...fv.bind('partnerId')} value={form.partnerId} onChange={(event) => setForm({ ...form, partnerId: event.target.value })}>{partners.map((partner) => <option key={partner.id} value={partner.id}>{partner.name}</option>)}</select><FieldError name="partnerId" message={fv.errors.partnerId} t={t} /></label><label><span>{t('operatingModelLabel')}</span><select value={form.operatingModel} onChange={(event) => setForm({ ...form, operatingModel: event.target.value as OperatingModel })}><option value="partner-managed">{t('partnerManaged')}</option><option value="organization-managed">{t('organizationManaged')}</option></select></label><label><span>{t('accountStatus')}</span><select value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value as 'active' | 'inactive' })}><option value="active">{t('active')}</option><option value="inactive">{t('inactive')}</option></select></label><label><span>{t('contactName')}</span><input maxLength={80} {...fv.bind('contactName')} value={form.contactName} onChange={(event) => setForm({ ...form, contactName: event.target.value })} /><FieldError name="contactName" message={fv.errors.contactName} t={t} /></label><label><span>{t('contactEmail')}</span><input type="email" maxLength={120} autoComplete="off" {...fv.bind('email')} value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /><FieldError name="email" message={fv.errors.email} t={t} /></label><label htmlFor="supplier-phone"><span>{t('phone')}</span><PhoneField id="supplier-phone" {...fv.bind('phone')} value={form.phone} onChange={(phone) => setForm({ ...form, phone })} /><FieldError name="phone" message={fv.errors.phone} t={t} /></label>{error && <p className="admin-form-error">{error}</p>}<div className="admin-form-actions"><button type="button" className="admin-secondary-button" onClick={() => setMode(null)}>{t('cancel')}</button><button className="admin-primary-button" type="submit">{t(mode === 'create' ? 'create' : 'save')}</button></div></form></AdminModal> : null}
    {mode === 'detail' && selected && <AdminModal icon={Building2} title={t('supplierDetails')} closeLabel={t('cancel')} onClose={() => setMode(null)}><div className="admin-detail-grid"><span>{t('supplierName')}</span><strong>{selected.name}</strong><span>{t('supplier')}</span><strong>{selected.id}</strong><span>{t('country')}</span><strong><CountryLabel country={selected.country} /></strong><span>{t('partner')}</span><strong>{partnerMap.get(selected.partnerId)}</strong><span>{t('operatingModelLabel')}</span><strong>{t(selected.operatingModel === 'partner-managed' ? 'partnerManaged' : 'organizationManaged')}</strong><span>{t('contactName')}</span><strong>{getContactDetails('suppliers', selected.id).contactName || '—'}</strong><span>{t('contactEmail')}</span><strong>{getContactDetails('suppliers', selected.id).email || '—'}</strong><span>{t('phone')}</span><strong>{getContactDetails('suppliers', selected.id).phone || '—'}</strong><span>{t('facilities')}</span><strong>{scope.facilities.filter((facility) => facility.supplierId === selected.id).length}</strong></div></AdminModal>}
  </div>;
}
