import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { CheckCircle2, Copy, FlaskConical, Info, Lock, Pencil, Plus, Rocket, Trash2 } from 'lucide-react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { useSession } from '../../../app/providers/SessionProvider';
import { createMethodology, FACILITY, type MethodologyParams, type WageBasis } from '../../../shared/methodology';
import { getRecords } from '../../../shared/services/records';
import { AdminModal, AdminPageHeader } from '../components/AdminPrimitives';
import { FieldError } from '../components/FieldError';
import { MAX_IN_KIND_CAP, MAX_NEAR_BAND, MAX_NOTES, deleteDraft, getVersionRows, inputFromRow, paramsFromInput, publishVersion, saveDraft, suggestNextVersion, validateVersionInput, type VersionErrors, type VersionInput, type VersionRow } from '../services/methodology.service';
import '../i18n';
import '../admin-portal.css';

const blank: VersionInput = { version: '', nearBandPercent: '5', inKindCapPercent: '25', wageBasis: 'take-home', excludeOvertime: true, notes: '' };
type Mode = null | { kind: 'form'; row?: VersionRow; basedOn?: VersionRow } | { kind: 'publish' | 'delete'; row: VersionRow };

const day = (iso?: string) => (iso ? new Date(iso).toLocaleDateString() : '—');
const describe = (row: VersionRow, t: TFunction) => (row.notes || (row.descriptionKey ? t(row.descriptionKey, { ns: 'common' }) : '')) as string;

/** "Take-home pay, without overtime" and similar, for the summary and the version list. */
const basisText = (params: MethodologyParams, t: (key: string) => string): string =>
  `${t(params.wageBasis === 'take-home' ? 'meth.basisTakeHome' : 'meth.basisGross')}${params.excludeOvertime ? `, ${t('meth.noOvertime')}` : ''}`;

export function AdminMethodologyPage() {
  const { t } = useTranslation('admin');
  const { user } = useSession();
  const [revision, setRevision] = useState(0);
  const [mode, setMode] = useState<Mode>(null);
  const [form, setForm] = useState<VersionInput>(blank);
  const [errors, setErrors] = useState<VersionErrors>({});
  const [submitted, setSubmitted] = useState(false);
  const [formError, setFormError] = useState('');
  const [actionError, setActionError] = useState('');
  const [notice, setNotice] = useState('');
  useEffect(() => { if (!notice) return undefined; const timer = window.setTimeout(() => setNotice(''), 6000); return () => window.clearTimeout(timer); }, [notice]);

  const rows = useMemo(() => getVersionRows(), [revision]); // eslint-disable-line react-hooks/exhaustive-deps
  const people = useMemo(() => new Map(getRecords('users').map((item) => [item.id, item.name])), [revision]); // eslint-disable-line react-hooks/exhaustive-deps
  const current = rows.find((row) => row.isCurrent);
  const editingId = mode?.kind === 'form' ? mode.row?.record?.id : undefined;
  const refresh = () => setRevision((value) => value + 1);
  const who = (id?: string) => (id ? people.get(id) ?? id : '—');

  // After the first failed save, keep the messages in step with what the user types.
  useEffect(() => { if (submitted && mode?.kind === 'form') setErrors(validateVersionInput(form, editingId)); }, [form, submitted]); // eslint-disable-line react-hooks/exhaustive-deps

  const openForm = (row?: VersionRow, basedOn?: VersionRow) => {
    setForm(row ? inputFromRow(row, row.version) : basedOn ? { ...inputFromRow(basedOn, suggestNextVersion()), notes: '' } : { ...blank, version: suggestNextVersion() });
    setErrors({}); setSubmitted(false); setFormError(''); setMode({ kind: 'form', ...(row ? { row } : {}), ...(basedOn ? { basedOn } : {}) });
  };
  const set = (name: keyof VersionInput) => (event: { target: { value: string } }) => setForm((value) => ({ ...value, [name]: event.target.value }));
  const close = () => { setMode(null); setActionError(''); };

  const submit = (event: FormEvent) => {
    event.preventDefault(); setSubmitted(true); setFormError('');
    const found = validateVersionInput(form, editingId); setErrors(found);
    if (Object.keys(found).length > 0 || !user || mode?.kind !== 'form') return;
    const result = saveDraft(user, form, { ...(editingId ? { id: editingId } : {}), ...(mode.basedOn ? { basedOnVersion: mode.basedOn.version } : {}) });
    if (!result.ok) { setFormError(t(result.error)); return; }
    close(); setNotice(t(editingId ? 'meth.draftUpdated' : 'meth.draftCreated')); refresh();
  };
  const confirmPublish = () => {
    if (!user || mode?.kind !== 'publish' || !mode.row.record) return;
    const result = publishVersion(user, mode.row.record.id);
    if (!result.ok) { setActionError(t(result.error)); return; }
    close(); setNotice(t('meth.published', { version: mode.row.version })); refresh();
  };
  const confirmDelete = () => {
    if (!user || mode?.kind !== 'delete' || !mode.row.record) return;
    const result = deleteDraft(user, mode.row.record.id);
    if (!result.ok) { setActionError(t(result.error)); return; }
    close(); setNotice(t('meth.draftDeleted')); refresh();
  };

  return <div className="admin-page">
    <AdminPageHeader title={t('meth.title')} subtitle={t('meth.intro')} action={<button type="button" className="admin-primary-button" onClick={() => openForm()}><Plus size={16} />{t('meth.add')}</button>} />
    {notice && <p className="admin-toast" role="status">{notice}</p>}

    <section className="admin-card bench-how"><h2>{t('meth.howTitle')}</h2>
      <ol><li>{t('meth.howDraft')}</li><li>{t('meth.howPublish')}</li><li>{t('meth.howCurrent')}</li><li>{t('meth.howSnapshot')}</li></ol></section>

    {current && <section className="admin-card meth-current"><div className="admin-card-heading"><div><h2>{t('meth.currentTitle')}</h2><p>{t('meth.currentHint')}</p></div><CheckCircle2 size={18} /></div>
      <dl className="kv-list"><div><dt>{t('meth.name')}</dt><dd>{current.methodologyId}</dd></div><div><dt>{t('meth.version')}</dt><dd>{current.version}</dd></div>
        <div><dt>{t('meth.basis')}</dt><dd>{basisText(current.params, t)}</dd></div>
        <div><dt>{t('meth.band')}</dt><dd>±{current.params.nearBandPercent}%</dd></div><div><dt>{t('meth.cap')}</dt><dd>{current.params.inKindCapPercentOfBenchmark}%</dd></div></dl></section>}

    <section className="admin-card admin-list-card"><div className="admin-card-heading"><div><h2>{t('meth.versionsTitle')}</h2><p>{t('meth.versionsHint')}</p></div><span className="count-pill">{rows.length}</span></div>
      <div className="admin-table-scroll"><table className="admin-table bench-table"><thead><tr><th>{t('meth.version')}</th><th>{t('status')}</th><th>{t('meth.basis')}</th><th>{t('meth.band')}</th><th>{t('meth.cap')}</th><th>{t('meth.note')}</th><th>{t('meth.by')}</th><th>{t('meth.usedBy')}</th><th>{t('bench.actions')}</th></tr></thead>
        <tbody>{rows.map((row) => <tr key={row.key}>
          <td><strong>{row.version}</strong>{row.isCurrent && <small className="bench-sample">{t('meth.currentTag')}</small>}</td>
          <td><span className={`admin-status ${row.status === 'published' ? 'bench-current' : 'bench-upcoming'}`}>{row.status === 'published' ? <><Lock size={12} aria-hidden="true" /> {t('meth.statusPublished')}</> : t('meth.statusDraft')}</span><small className="bench-sample">{t(row.builtIn ? 'meth.builtIn' : 'meth.custom')}</small></td>
          <td>{basisText(row.params, t)}</td><td className="bench-num">±{row.params.nearBandPercent}%</td><td className="bench-num">{row.params.inKindCapPercentOfBenchmark}%</td>
          <td>{describe(row, t)}{row.record?.basedOnVersion && <small className="bench-sample">{t('meth.basedOn', { version: row.record.basedOnVersion })}</small>}</td>
          <td>{row.builtIn ? t('meth.shipsWithApp') : <>{who(row.status === 'published' ? row.publishedBy : row.createdBy)}<small className="bench-sample">{day(row.status === 'published' ? row.publishedAt : row.createdAt)}</small></>}</td>
          <td className="bench-num">{row.usedBy}</td>
          <td><div className="admin-row-actions">
            {row.status === 'draft' && <><button type="button" title={t('edit')} aria-label={`${t('edit')} ${row.version}`} onClick={() => openForm(row)}><Pencil size={15} /></button>
              <button type="button" title={t('meth.publish')} aria-label={`${t('meth.publish')} ${row.version}`} onClick={() => { setActionError(''); setMode({ kind: 'publish', row }); }}><Rocket size={15} /></button>
              <button type="button" title={t('bench.delete')} aria-label={`${t('bench.delete')} ${row.version}`} onClick={() => { setActionError(''); setMode({ kind: 'delete', row }); }}><Trash2 size={15} /></button></>}
            {row.status === 'published' && <button type="button" title={t('meth.copy')} aria-label={`${t('meth.copy')} ${row.version}`} onClick={() => openForm(undefined, row)}><Copy size={15} /></button>}
          </div></td></tr>)}</tbody></table></div></section>

    {mode?.kind === 'form' && <AdminModal icon={FlaskConical} title={t(editingId ? 'meth.editDraft' : 'meth.newDraft')} subtitle={mode.basedOn ? t('meth.basedOn', { version: mode.basedOn.version }) : undefined} closeLabel={t('cancel')} onClose={close}>
      <form className="admin-form-grid" noValidate onSubmit={submit}>
        <label><span>{t('meth.version')}</span><input value={form.version} placeholder="1.2.0" maxLength={11} aria-invalid={errors.version ? true : undefined} onChange={set('version')} /><small className="field-hint">{t('meth.versionHint')}</small><FieldError name="version" message={errors.version} t={t} /></label>
        <label><span>{t('meth.basisLabel')}</span><select value={form.wageBasis} onChange={(event) => setForm((current) => ({ ...current, wageBasis: event.target.value as WageBasis }))}><option value="take-home">{t('meth.basisTakeHome')}</option><option value="gross">{t('meth.basisGross')}</option></select><small className="field-hint">{t('meth.basisHint')}</small></label>
        <label className="admin-check-row"><input type="checkbox" checked={form.excludeOvertime} onChange={(event) => setForm((current) => ({ ...current, excludeOvertime: event.target.checked }))} /><span>{t('meth.excludeOvertime')}</span><small className="field-hint">{t('meth.excludeOvertimeHint')}</small></label>
        <label><span>{t('meth.bandLabel')}</span><input inputMode="decimal" value={form.nearBandPercent} aria-invalid={errors.nearBandPercent ? true : undefined} onChange={set('nearBandPercent')} /><small className="field-hint">{t('meth.bandHint', { max: MAX_NEAR_BAND })}</small><FieldError name="nearBandPercent" message={errors.nearBandPercent} t={t} /></label>
        <label><span>{t('meth.capLabel')}</span><input inputMode="decimal" value={form.inKindCapPercent} aria-invalid={errors.inKindCapPercent ? true : undefined} onChange={set('inKindCapPercent')} /><small className="field-hint">{t('meth.capHint', { max: MAX_IN_KIND_CAP })}</small><FieldError name="inKindCapPercent" message={errors.inKindCapPercent} t={t} /></label>
        <label className="admin-form-wide"><span>{t('meth.notesLabel')}</span><input maxLength={MAX_NOTES} value={form.notes} aria-invalid={errors.notes ? true : undefined} onChange={set('notes')} /><small className="field-hint">{t('meth.notesHint')}</small><FieldError name="notes" message={errors.notes} t={t} /></label>
        <Preview form={form} t={t} />
        {formError && <p className="admin-form-error" role="alert">{formError}</p>}
        <div className="admin-form-actions"><button type="button" className="admin-secondary-button" onClick={close}>{t('cancel')}</button><button className="admin-primary-button" type="submit">{t('meth.saveDraft')}</button></div>
      </form></AdminModal>}

    {mode?.kind === 'publish' && <AdminModal icon={Rocket} title={t('meth.publishTitle', { version: mode.row.version })} closeLabel={t('cancel')} onClose={close}>
      <p>{t('meth.publishBody', { version: mode.row.version })}</p>
      <ul className="meth-consequences"><li>{t('meth.publishLocks')}</li><li>{t('meth.publishNew', { version: mode.row.version })}</li><li>{t('meth.publishOld')}</li></ul>
      {actionError && <p className="admin-form-error" role="alert">{actionError}</p>}
      <div className="admin-form-actions"><button type="button" className="admin-secondary-button" onClick={close}>{t('cancel')}</button><button type="button" className="admin-primary-button" onClick={confirmPublish}>{t('meth.publishYes')}</button></div></AdminModal>}

    {mode?.kind === 'delete' && <AdminModal icon={Trash2} title={t('meth.deleteTitle')} closeLabel={t('cancel')} onClose={close}>
      <p>{t('meth.deleteBody', { version: mode.row.version })}</p>
      {actionError && <p className="admin-form-error" role="alert">{actionError}</p>}
      <div className="admin-form-actions"><button type="button" className="admin-secondary-button" onClick={close}>{t('cancel')}</button><button type="button" className="admin-primary-button danger" onClick={confirmDelete}>{t('meth.deleteYes')}</button></div></AdminModal>}
  </div>;
}

/** Shows what the entered settings would do to a made-up facility, so the effect of a change is visible before publishing. */
function Preview({ form, t }: { form: VersionInput; t: TFunction }) {
  const [sample, setSample] = useState({ benchmark: '1000', gross: '900', net: '780', overtime: '60', inKind: '400' });
  const errors = validateVersionInput({ ...form, version: '9.9.9', notes: 'x' });
  const valid = !errors.nearBandPercent && !errors.inKindCapPercent;
  const num = (value: string) => Number(value.replace(',', '.'));
  const result = valid && num(sample.benchmark) > 0 ? createMethodology({ id: 'preview', version: '0.0.0', descriptionKey: '', params: paramsFromInput(form) }).assess({ benchmarkAmount: num(sample.benchmark), currency: '', scopes: { [FACILITY]: { grossPay: num(sample.gross) || 0, netPay: num(sample.net) || 0, overtimePay: num(sample.overtime) || 0, inKindTotal: num(sample.inKind) || 0 } } }).facility : undefined;
  const field = (key: keyof typeof sample, label: string) => <label><span>{label}</span><input inputMode="decimal" value={sample[key]} onChange={(event) => setSample((value) => ({ ...value, [key]: event.target.value }))} /></label>;
  return <fieldset className="admin-form-wide meth-preview"><legend><Info size={13} aria-hidden="true" /> {t('meth.previewTitle')}</legend><p>{t('meth.previewHint')}</p>
    <div className="meth-preview-inputs">{field('benchmark', t('meth.sampleBenchmark'))}{field('gross', t('meth.sampleGross'))}{field('net', t('meth.sampleNet'))}{field('overtime', t('meth.sampleOvertime'))}{field('inKind', t('meth.sampleInKind'))}</div>
    {result ? <p className="meth-preview-result" role="status">{t('meth.previewResult', { counted: result.inKindCounted.toFixed(0), excess: result.inKindExcess.toFixed(0), wage: result.countedWage.toFixed(0), gap: result.gapPercent.toFixed(1), status: t(`assessmentStates.${result.status}`) })}</p> : <p className="meth-preview-result">{t('meth.previewInvalid')}</p>}
  </fieldset>;
}
