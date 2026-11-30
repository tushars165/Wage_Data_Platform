import { useMemo, useState, type FormEvent } from 'react';
import { Eye, Handshake, Pencil, Plus, Search, SearchX } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { useSession } from '../../../app/providers/SessionProvider';
import { CountryLabel, CountrySelect } from '../../../shared/components/CountrySelect';
import { SortableTh } from '../../../shared/components/SortableTh';
import { useSortable } from '../../../shared/hooks/use-sortable';
import type { Partner } from '../../../shared/types';
import { canManagePartners } from '../../../shared/utils/role-permissions';
import { AdminEmptyState, AdminModal, AdminPageHeader } from '../components/AdminPrimitives';
import { FieldError, useFieldValidation } from '../components/FieldError';
import { createPartner, getPartnerSummaries, updatePartner, type PartnerSummary } from '../services/admin-data.service';
import { partnerSchema } from '../validation';
import '../i18n';
import '../admin-portal.css';
import { newestFirst } from '../../../shared/utils/record-order';

type FormState = { name: string; country: string };

/** Share of open-cycle assignments with a submitted or approved report, or null when nothing is open. */
export const completionOf = (summary: PartnerSummary): number | null =>
  summary.openAssignments ? Math.round((summary.openCompleted / summary.openAssignments) * 100) : null;

/** Partners the viewer may see, with their suppliers, people and reporting progress. Organization admins add and edit them. */
export function AdminPartnersPage() {
  const { t } = useTranslation('admin');
  const { user } = useSession();
  const [revision, setRevision] = useState(0);
  const summaries = useMemo(() => getPartnerSummaries(user), [user, revision]);
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<Partner | 'new' | null>(null);
  const [form, setForm] = useState<FormState>({ name: '', country: '' });
  const [error, setError] = useState('');
  const fv = useFieldValidation(partnerSchema, form);
  const editable = canManagePartners(user);

  const term = query.trim().toLowerCase();
  // Newest partner first until a column is sorted.
  const filtered = newestFirst(summaries, (item) => item.partner).filter((item) => !term || `${item.partner.name} ${item.partner.country} ${item.partner.id}`.toLowerCase().includes(term));
  const { sorted, sort, toggle } = useSortable(filtered, {
    name: (r) => r.partner.name, country: (r) => r.partner.country, suppliers: (r) => r.suppliers.length, facilities: (r) => r.facilities.length,
    admins: (r) => r.admins.length, completion: (r) => completionOf(r) ?? -1, waiting: (r) => r.waitingReview, below: (r) => r.belowBenchmark,
  });

  const openCreate = () => { setEditing('new'); setForm({ name: '', country: '' }); setError(''); fv.reset(); };
  const openEdit = (partner: Partner) => { setEditing(partner); setForm({ name: partner.name, country: partner.country }); setError(''); fv.reset(); };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setError('');
    if (!fv.check(event) || !user || !editing) return;
    const values = { name: form.name.trim(), country: form.country.trim() };
    const organizationId = editing === 'new' ? user.organizationId : editing.organizationId;
    if (!organizationId) { setError(t('partnersPage.saveFailed')); return; }
    const saved = editing === 'new' ? createPartner(user, { ...values, organizationId }) : updatePartner(user, { ...editing, ...values });
    if (!saved) { setError(t('partnersPage.saveFailed')); return; }
    setEditing(null); setRevision((value) => value + 1);
  };

  return <div className="admin-page">
    <AdminPageHeader title={t('partnersPage.title')} subtitle={user?.partnerId ? t('partnersPage.introOwn') : t('partnersPage.intro')}
      action={editable ? <button className="admin-primary-button" onClick={openCreate}><Plus size={16} />{t('partnersPage.add')}</button> : undefined} />
    <section className="admin-card admin-list-card">
      {summaries.length > 1 && <div className="admin-list-toolbar"><label className="admin-search"><Search size={16} /><span className="sr-only">{t('partnersPage.search')}</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t('partnersPage.search')} /></label></div>}
      {sorted.length === 0
        ? (summaries.length === 0
          ? <AdminEmptyState icon={Handshake} title={t('partnersPage.empty')} description={editable ? t('partnersPage.emptyDesc') : t('partnersPage.readOnly')} action={editable ? <button type="button" className="admin-primary-button" onClick={openCreate}><Plus size={16} />{t('partnersPage.add')}</button> : undefined} />
          : <AdminEmptyState variant="search" icon={SearchX} title={t('noResultsTitle')} description={t('noResultsDesc')} action={<button type="button" className="admin-secondary-button" onClick={() => setQuery('')}>{t('clearFilters')}</button>} />)
        : <div className="admin-table-scroll"><table className="admin-table partner-table">
          <thead><tr>
            <SortableTh label={t('partnersPage.name')} sortKey="name" sort={sort} onToggle={toggle} />
            <SortableTh label={t('partnersPage.country')} sortKey="country" sort={sort} onToggle={toggle} />
            <SortableTh label={t('partnersPage.suppliers')} sortKey="suppliers" sort={sort} onToggle={toggle} />
            <SortableTh label={t('partnersPage.facilities')} sortKey="facilities" sort={sort} onToggle={toggle} />
            <SortableTh label={t('partnersPage.admins')} sortKey="admins" sort={sort} onToggle={toggle} />
            <SortableTh label={t('partnersPage.completion')} sortKey="completion" sort={sort} onToggle={toggle} />
            <SortableTh label={t('partnersPage.waiting')} sortKey="waiting" sort={sort} onToggle={toggle} />
            <SortableTh label={t('partnersPage.below')} sortKey="below" sort={sort} onToggle={toggle} />
            <th>{t('action')}</th>
          </tr></thead>
          <tbody>{sorted.map((item) => {
            const percent = completionOf(item);
            return <tr key={item.partner.id}>
              <td><Link className="admin-entity-cell partner-name-link" to={`/admin/partners/${encodeURIComponent(item.partner.id)}`}><span className="admin-entity-icon"><Handshake size={15} /></span><span><strong>{item.partner.name}</strong><small className="admin-cell-sub">{item.partner.id}</small></span></Link></td>
              <td><CountryLabel country={item.partner.country} /></td>
              <td className="num">{item.suppliers.length}</td>
              <td className="num">{item.facilities.length}</td>
              <td className="num">{item.admins.length}</td>
              <td>{percent === null ? <span className="admin-cell-sub">{t('partnersPage.noOpen')}</span> : <div className="partner-progress"><div className="admin-progress-track" role="img" aria-label={`${percent}%`}><span style={{ width: `${percent}%` }} /></div><small>{t('partnersPage.completionOf', { done: item.openCompleted, total: item.openAssignments })}</small></div>}</td>
              <td className="num">{item.waitingReview > 0 ? <span className="partner-count attention">{item.waitingReview}</span> : 0}</td>
              <td className="num">{item.belowBenchmark > 0 ? <span className="partner-count warn">{item.belowBenchmark}</span> : 0}</td>
              <td><div className="admin-row-actions">
                <Link className="admin-icon-button" to={`/admin/partners/${encodeURIComponent(item.partner.id)}`} aria-label={t('partnersPage.viewPartner', { name: item.partner.name })} title={t('partnersPage.view')}><Eye size={15} /></Link>
                {editable && <button type="button" className="admin-icon-button" onClick={() => openEdit(item.partner)} aria-label={t('partnersPage.editPartner', { name: item.partner.name })} title={t('partnersPage.edit')}><Pencil size={15} /></button>}
              </div></td>
            </tr>;
          })}</tbody>
        </table></div>}
    </section>
    {editing && <PartnerForm title={t(editing === 'new' ? 'partnersPage.add' : 'partnersPage.edit')} form={form} setForm={setForm} fv={fv} error={error} onSubmit={submit} onClose={() => setEditing(null)} submitLabel={t(editing === 'new' ? 'create' : 'save')} />}
  </div>;
}

/** Add or edit a partner: its name and country. Shared by the list and the detail page. */
export function PartnerForm({ title, form, setForm, fv, error, onSubmit, onClose, submitLabel }: {
  title: string; form: FormState; setForm: (next: FormState) => void; fv: ReturnType<typeof useFieldValidation>; error: string;
  onSubmit: (event: FormEvent) => void; onClose: () => void; submitLabel: string;
}) {
  const { t } = useTranslation('admin');
  return <AdminModal icon={Handshake} title={title} closeLabel={t('cancel')} onClose={onClose}>
    <form className="admin-form-grid" noValidate onSubmit={onSubmit}>
      <label><span>{t('partnersPage.name')}</span><input required maxLength={80} {...fv.bind('name')} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /><FieldError name="name" message={fv.errors.name} t={t} /></label>
      <label><span>{t('partnersPage.country')}</span><CountrySelect {...fv.bind('country')} value={form.country} onChange={(country) => setForm({ ...form, country })} /><FieldError name="country" message={fv.errors.country} t={t} /></label>
      {error && <p className="admin-form-error admin-form-wide" role="alert">{error}</p>}
      <div className="admin-form-actions admin-form-wide"><button type="button" className="admin-secondary-button" onClick={onClose}>{t('cancel')}</button><button type="submit" className="admin-primary-button">{submitLabel}</button></div>
    </form>
  </AdminModal>;
}
