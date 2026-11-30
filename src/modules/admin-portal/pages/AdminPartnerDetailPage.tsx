import { useMemo, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowUpRight, Building2, ClipboardCheck, Factory, FileText, Handshake, Pencil, Scale, Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router-dom';
import { useSession } from '../../../app/providers/SessionProvider';
import { CountryLabel } from '../../../shared/components/CountrySelect';
import { getRecords } from '../../../shared/services/records';
import { canManage } from '../services/admin-data.service';
import { canManagePartners } from '../../../shared/utils/role-permissions';
import { AdminEmptyState } from '../components/AdminPrimitives';
import { useFieldValidation } from '../components/FieldError';
import { getPartnerSummaries, updatePartner } from '../services/admin-data.service';
import { partnerSchema } from '../validation';
import { PartnerForm, completionOf } from './AdminPartnersPage';
import '../i18n';
import '../admin-portal.css';

/** One partner: its figures, suppliers, partner admins and latest reports. */
export function AdminPartnerDetailPage() {
  const { t, i18n } = useTranslation('admin');
  const { id = '' } = useParams();
  const { user } = useSession();
  const [revision, setRevision] = useState(0);
  const summary = useMemo(() => getPartnerSummaries(user).find((item) => item.partner.id === id), [user, id, revision]);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ name: '', country: '' });
  const [error, setError] = useState('');
  const fv = useFieldValidation(partnerSchema, form);

  if (!summary) return <div className="admin-page"><section className="admin-card"><AdminEmptyState icon={Handshake} title={t('partnersPage.notFoundTitle')} description={t('partnersPage.notFound')} action={<Link className="admin-secondary-button" to="/admin/partners"><ArrowLeft size={15} />{t('partnersPage.back')}</Link>} /></section></div>;

  const { partner } = summary;
  const editable = canManagePartners(user);
  const percent = completionOf(summary);
  const facilitiesBySupplier = (supplierId: string) => summary.facilities.filter((facility) => facility.supplierId === supplierId).length;
  const facilityName = new Map(summary.facilities.map((facility) => [facility.id, facility.name]));
  const cycles = new Map(getRecords('reportingCycles').map((cycle) => [cycle.id, cycle]));
  const assessments = new Map(getRecords('wageAssessments').map((assessment) => [assessment.reportId, assessment]));
  const recent = [...summary.reports].sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '')).slice(0, 8);
  const date = (value?: string) => value ? new Date(value).toLocaleDateString(i18n.language, { day: 'numeric', month: 'short', year: 'numeric' }) : '—';

  const openEdit = () => { setForm({ name: partner.name, country: partner.country }); setError(''); fv.reset(); setEditing(true); };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setError('');
    if (!fv.check(event) || !user) return;
    if (!updatePartner(user, { ...partner, name: form.name.trim(), country: form.country.trim() })) { setError(t('partnersPage.saveFailed')); return; }
    setEditing(false); setRevision((value) => value + 1);
  };

  const kpis = [
    { label: t('partnersPage.suppliers'), value: summary.suppliers.length, icon: Building2, tone: 'violet' },
    { label: t('partnersPage.facilities'), value: summary.facilities.length, icon: Factory, tone: 'blue' },
    { label: t('partnersPage.completion'), value: percent === null ? '—' : `${percent}%`, sub: percent === null ? t('partnersPage.noOpen') : t('partnersPage.completionOf', { done: summary.openCompleted, total: summary.openAssignments }), icon: ClipboardCheck, tone: 'green' },
    { label: t('partnersPage.waiting'), value: summary.waitingReview, icon: FileText, tone: 'amber' },
    { label: t('partnersPage.below'), value: summary.belowBenchmark, icon: Scale, tone: 'rose' },
  ];

  return <div className="admin-page partner-detail">
    <Link className="partner-back" to="/admin/partners"><ArrowLeft size={15} />{t('partnersPage.back')}</Link>
    <header className="partner-head">
      <span className="partner-head-icon" aria-hidden="true"><Handshake size={22} /></span>
      <div className="partner-head-copy"><h1>{partner.name}</h1><p><CountryLabel country={partner.country} /> · {t('partnersPage.partnerId')} {partner.id}</p></div>
      {editable && <button type="button" className="admin-secondary-button" onClick={openEdit}><Pencil size={15} />{t('partnersPage.edit')}</button>}
    </header>

    <div className="partner-kpis">{kpis.map(({ label, value, sub, icon: Icon, tone }) => <article className="admin-card partner-kpi" key={label}>
      <span className={`partner-kpi-icon ${tone}`} aria-hidden="true"><Icon size={17} /></span>
      <span className="partner-kpi-label">{label}</span><strong>{value}</strong>{sub && <small>{sub}</small>}
    </article>)}</div>

    <div className="partner-grid">
      <section className="admin-card">
        <div className="admin-card-heading"><div><h2>{t('partnersPage.supplierList')}</h2></div>{canManage(user, 'manage-suppliers') && <Link className="admin-link-button" to="/admin/suppliers">{t('partnersPage.manageSuppliers')}<ArrowUpRight size={14} /></Link>}</div>
        {summary.suppliers.length === 0 ? <AdminEmptyState variant="compact" icon={Building2} description={t('partnersPage.noSuppliers')} /> : <div className="admin-table-scroll"><table className="admin-table">
          <thead><tr><th>{t('supplierName')}</th><th>{t('partnersPage.country')}</th><th className="num">{t('partnersPage.facilities')}</th><th>{t('partnersPage.model')}</th><th>{t('accountStatus')}</th></tr></thead>
          <tbody>{summary.suppliers.map((supplier) => <tr key={supplier.id}>
            <td><strong>{supplier.name}</strong><small className="admin-cell-sub">{supplier.id}</small></td>
            <td><CountryLabel country={supplier.country} /></td>
            <td className="num">{facilitiesBySupplier(supplier.id)}</td>
            <td>{t(supplier.operatingModel === 'partner-managed' ? 'partnerManaged' : 'organizationManaged')}</td>
            <td><span className={`admin-status ${supplier.status}`}>{t(supplier.status)}</span></td>
          </tr>)}</tbody>
        </table></div>}
      </section>

      <section className="admin-card">
        <div className="admin-card-heading"><div><h2>{t('partnersPage.adminList')}</h2></div><Users size={18} aria-hidden="true" /></div>
        {summary.admins.length === 0
          ? <AdminEmptyState variant="compact" icon={Users} description={t('partnersPage.noAdmins')} action={canManage(user, 'manage-users') ? <Link className="admin-link-button" to="/admin/users">{t('partnersPage.manageUsers')}<ArrowUpRight size={14} /></Link> : undefined} />
          : <ul className="partner-people">{summary.admins.map((person) => <li key={person.id}>
            <span className="avatar" aria-hidden="true">{person.name.split(' ').map((part) => part[0]).slice(0, 2).join('').toUpperCase()}</span>
            <span className="partner-person"><strong>{person.name}</strong><small>{person.email}</small></span>
            <span className={`admin-status ${person.active === false ? 'inactive' : 'active'}`}>{t(person.active === false ? 'partnersPage.inactive' : 'partnersPage.active')}</span>
          </li>)}</ul>}
      </section>
    </div>

    <section className="admin-card">
      <div className="admin-card-heading"><div><h2>{t('partnersPage.recentReports')}</h2></div><Link className="admin-link-button" to="/admin/reports">{t('partnersPage.allReports')}<ArrowUpRight size={14} /></Link></div>
      {recent.length === 0 ? <AdminEmptyState variant="compact" icon={FileText} description={t('partnersPage.noReports')} /> : <div className="admin-table-scroll"><table className="admin-table">
        <thead><tr><th>{t('partnersPage.facility')}</th><th>{t('partnersPage.cycle')}</th><th>{t('partnersPage.status')}</th><th>{t('partnersPage.assessment')}</th><th>{t('partnersPage.updated')}</th><th>{t('action')}</th></tr></thead>
        <tbody>{recent.map((report) => { const assessment = assessments.get(report.id); return <tr key={report.id}>
          <td><strong>{facilityName.get(report.facilityId) ?? report.facilityId}</strong></td>
          <td>{cycles.get(report.cycleId)?.name ?? report.cycleId}</td>
          <td><span className={`admin-status ${report.status}`}>{t(`statuses.${report.status}`)}</span></td>
          <td>{assessment ? <span className={`admin-status ${assessment.status}`}>{t(`assessmentStates.${assessment.status}`)}</span> : '—'}</td>
          <td>{date(report.updatedAt)}</td>
          <td><Link className="admin-link-button" to={`/admin/reports/${encodeURIComponent(report.id)}`}>{t('partnersPage.view')}<ArrowUpRight size={14} /></Link></td>
        </tr>; })}</tbody>
      </table></div>}
    </section>

    {editing && <PartnerForm title={t('partnersPage.edit')} form={form} setForm={setForm} fv={fv} error={error} onSubmit={submit} onClose={() => setEditing(false)} submitLabel={t('save')} />}
  </div>;
}
