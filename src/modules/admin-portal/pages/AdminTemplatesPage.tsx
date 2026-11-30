import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Copy, Download, FileJson, Lock, Pencil, Plus, Rocket, Trash2, Upload } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useSession } from '../../../app/providers/SessionProvider';
import { downloadBlob } from '../../../shared/spreadsheet';
import { getRecords } from '../../../shared/services/records';
import { AdminModal, AdminPageHeader } from '../components/AdminPrimitives';
import { MAX_JSON_BYTES, deleteTemplateDraft, draftIssues, getTemplateRows, parseTemplateJson, publishTemplate, templateToJson, type TemplateRow } from '../services/template.service';
import '../i18n';
import '../admin-portal.css';

type Mode = null
  | { kind: 'json' | 'publish' | 'delete'; row: TemplateRow }
  | { kind: 'import' };

const EDITOR = '/admin/templates';
const day = (iso?: string) => (iso ? new Date(iso).toLocaleDateString() : '—');

export function AdminTemplatesPage() {
  const { t } = useTranslation('admin');
  const { user } = useSession();
  const [revision, setRevision] = useState(0);
  const navigate = useNavigate();
  const location = useLocation();
  const [mode, setMode] = useState<Mode>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [pasted, setPasted] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);
  // A message left by the editor page after saving.
  useEffect(() => { const key = (location.state as { notice?: string } | null)?.notice; if (key) { setNotice(t(key)); navigate(location.pathname, { replace: true, state: null }); } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!notice) return undefined; const timer = window.setTimeout(() => setNotice(''), 6000); return () => window.clearTimeout(timer); }, [notice]);

  const rows = useMemo(() => getTemplateRows(), [revision]); // eslint-disable-line react-hooks/exhaustive-deps
  const people = useMemo(() => new Map(getRecords('users').map((item) => [item.id, item.name])), [revision]); // eslint-disable-line react-hooks/exhaustive-deps
  const who = (id?: string) => (id ? people.get(id) ?? id : '—');
  const refresh = () => setRevision((value) => value + 1);
  const close = () => { setMode(null); setError(''); setPasted(''); };
  const current = rows.find((row) => row.isCurrent);

  /** A new draft starts as a copy, so the questions the methodology needs (headcount, gross pay…) are already there. */
  const startFrom = (row: TemplateRow) => navigate(`${EDITOR}/new?from=${encodeURIComponent(row.version)}`);
  const edit = (row: TemplateRow) => { if (row.record) navigate(`${EDITOR}/${row.record.id}`); };

  const publish = () => {
    if (!user || mode?.kind !== 'publish' || !mode.row.record) return;
    const result = publishTemplate(user, mode.row.record.id);
    if (!result.ok) { setError(t(result.error)); return; }
    close(); setNotice(t('quest.published', { version: mode.row.version })); refresh();
  };
  const remove = () => {
    if (!user || mode?.kind !== 'delete' || !mode.row.record) return;
    const result = deleteTemplateDraft(user, mode.row.record.id);
    if (!result.ok) { setError(t(result.error)); return; }
    close(); setNotice(t('quest.draftDeleted')); refresh();
  };
  const openImported = (text: string) => {
    const result = parseTemplateJson(text);
    if (!result.ok) { setError(t(result.error)); return; }
    setError(''); setPasted(''); setMode(null); navigate(`${EDITOR}/new`, { state: { draft: result.draft } });
  };
  const loadFile = async (file: File | undefined) => {
    setError('');
    if (!file) return;
    if (!/\.json$/i.test(file.name)) { setError(t('quest.notJson')); return; }
    if (file.size > MAX_JSON_BYTES) { setError(t('quest.jsonTooBig')); return; }
    try { openImported(await file.text()); } catch { setError(t('quest.jsonInvalid')); }
  };
  const copyJson = async (json: string) => { try { await navigator.clipboard.writeText(json); setNotice(t('quest.copied')); } catch { setError(t('quest.copyFailed')); } };

  return <div className="admin-page">
    <AdminPageHeader title={t('quest.title')} subtitle={t('quest.intro')} action={<div className="admin-header-actions">
      <button type="button" className="admin-secondary-button" onClick={() => { setError(''); setMode({ kind: 'import' }); }}><Upload size={16} />{t('quest.importJson')}</button>
      {current && <button type="button" className="admin-primary-button" onClick={() => startFrom(current)}><Plus size={16} />{t('quest.add')}</button>}</div>} />
    {notice && <p className="admin-toast" role="status">{notice}</p>}

    <section className="admin-card bench-how"><h2>{t('quest.howTitle')}</h2>
      <ol><li>{t('quest.howBuild')}</li><li>{t('quest.howPublish')}</li><li>{t('quest.howCycle')}</li><li>{t('quest.howPinned')}</li><li>{t('quest.howSimulated')}</li></ol></section>

    <section className="admin-card admin-list-card"><div className="admin-card-heading"><div><h2>{t('quest.versionsTitle')}</h2><p>{t('quest.versionsHint')}</p></div><span className="count-pill">{rows.length}</span></div>
      <div className="admin-table-scroll"><table className="admin-table bench-table"><thead><tr><th>{t('meth.version')}</th><th>{t('quest.name')}</th><th>{t('status')}</th><th>{t('quest.questions')}</th><th>{t('quest.usedByCycles')}</th><th>{t('quest.usedByReports')}</th><th>{t('meth.by')}</th><th>{t('bench.actions')}</th></tr></thead>
        <tbody>{rows.map((row) => <tr key={row.key}>
          <td><strong>{row.version}</strong>{row.isCurrent && <small className="bench-sample">{t('meth.currentTag')}</small>}</td>
          <td>{row.name}{row.notes && <small className="bench-sample">{row.notes}</small>}{row.record?.basedOnVersion && <small className="bench-sample">{t('meth.basedOn', { version: row.record.basedOnVersion })}</small>}</td>
          <td><span className={`admin-status ${row.status === 'published' ? 'bench-current' : 'bench-upcoming'}`}>{row.status === 'published' ? <><Lock size={12} aria-hidden="true" /> {t('meth.statusPublished')}</> : t('meth.statusDraft')}</span><small className="bench-sample">{t(row.builtIn ? 'meth.builtIn' : 'meth.custom')}</small></td>
          <td className="bench-num">{row.questions}</td><td className="bench-num">{row.usedByCycles}</td><td className="bench-num">{row.usedByReports}</td>
          <td>{row.builtIn ? t('meth.shipsWithApp') : <>{who(row.status === 'published' ? row.publishedBy : row.createdBy)}<small className="bench-sample">{day(row.status === 'published' ? row.publishedAt : row.createdAt)}</small></>}</td>
          <td><div className="admin-row-actions">
            <button type="button" title={t('quest.viewJson')} aria-label={`${t('quest.viewJson')} ${row.version}`} onClick={() => { setError(''); setMode({ kind: 'json', row }); }}><FileJson size={15} /></button>
            {row.status === 'draft' && <><button type="button" title={t('edit')} aria-label={`${t('edit')} ${row.version}`} onClick={() => edit(row)}><Pencil size={15} /></button>
              <button type="button" title={t('meth.publish')} aria-label={`${t('meth.publish')} ${row.version}`} onClick={() => { setError(''); setMode({ kind: 'publish', row }); }}><Rocket size={15} /></button>
              <button type="button" title={t('bench.delete')} aria-label={`${t('bench.delete')} ${row.version}`} onClick={() => { setError(''); setMode({ kind: 'delete', row }); }}><Trash2 size={15} /></button></>}
            {row.status === 'published' && <button type="button" title={t('meth.copy')} aria-label={`${t('meth.copy')} ${row.version}`} onClick={() => startFrom(row)}><Copy size={15} /></button>}
          </div></td></tr>)}</tbody></table></div></section>

    {mode?.kind === 'json' && (() => { const json = templateToJson(mode.row.catalogue); return <AdminModal wide icon={FileJson} title={t('quest.jsonTitle', { version: mode.row.version })} subtitle={t('quest.jsonHint')} closeLabel={t('cancel')} onClose={close}>
      <textarea className="qe-json" readOnly value={json} aria-label={t('quest.jsonTitle', { version: mode.row.version })} rows={16} />
      {error && <p className="admin-form-error" role="alert">{error}</p>}
      <div className="admin-form-actions"><button type="button" className="admin-secondary-button" onClick={() => void copyJson(json)}><Copy size={15} />{t('quest.copy')}</button>
        <button type="button" className="admin-primary-button" onClick={() => downloadBlob(new Blob([json], { type: 'application/json' }), `template-${mode.row.version}.json`)}><Download size={15} />{t('quest.download')}</button></div></AdminModal>; })()}

    {mode?.kind === 'import' && <AdminModal wide icon={Upload} title={t('quest.importTitle')} subtitle={t('quest.importIntro')} closeLabel={t('cancel')} onClose={close}>
      <div className="bench-drop"><Upload size={22} aria-hidden="true" /><div><strong>{t('quest.importChoose')}</strong><p>{t('quest.importFormat')}</p></div>
        <button type="button" className="admin-secondary-button" onClick={() => fileInput.current?.click()}>{t('bench.chooseFile')}</button>
        <input ref={fileInput} type="file" accept=".json,application/json" className="sr-only" aria-label={t('bench.chooseFile')} onChange={(event) => { void loadFile(event.target.files?.[0]); event.target.value = ''; }} /></div>
      <label className="qe-field"><span>{t('quest.importPaste')}</span><textarea className="qe-json" rows={8} value={pasted} onChange={(event) => setPasted(event.target.value)} /></label>
      {error && <p className="admin-form-error" role="alert">{error}</p>}
      <div className="admin-form-actions"><button type="button" className="admin-secondary-button" onClick={close}>{t('cancel')}</button><button type="button" className="admin-primary-button" disabled={!pasted.trim()} onClick={() => openImported(pasted)}>{t('quest.importContinue')}</button></div></AdminModal>}

    {mode?.kind === 'publish' && (() => { const issues = draftIssues({ version: mode.row.version, name: mode.row.name, notes: mode.row.notes, categories: mode.row.catalogue.categories, sections: mode.row.catalogue.sections, measures: mode.row.catalogue.measures, documents: mode.row.catalogue.documents ?? [] });
      return <AdminModal icon={Rocket} title={t('quest.publishTitle', { version: mode.row.version })} closeLabel={t('cancel')} onClose={close}>
        {issues.length > 0 ? <><p className="admin-form-error" role="alert">{t('quest.errNotReady')}</p><ul className="meth-consequences">{issues.slice(0, 8).map((issue, i) => <li key={i}>{t(`quest.issue.${issue.key}`, issue.params)}</li>)}</ul></>
          : <><p>{t('quest.publishBody', { version: mode.row.version })}</p><ul className="meth-consequences"><li>{t('quest.publishLocks')}</li><li>{t('quest.publishCycles')}</li><li>{t('quest.publishOld')}</li></ul></>}
        {error && <p className="admin-form-error" role="alert">{error}</p>}
        <div className="admin-form-actions"><button type="button" className="admin-secondary-button" onClick={close}>{t('cancel')}</button><button type="button" className="admin-primary-button" disabled={issues.length > 0} onClick={publish}>{t('meth.publishYes')}</button></div></AdminModal>; })()}

    {mode?.kind === 'delete' && <AdminModal icon={Trash2} title={t('quest.deleteTitle')} closeLabel={t('cancel')} onClose={close}>
      <p>{t('quest.deleteBody', { version: mode.row.version })}</p>{error && <p className="admin-form-error" role="alert">{error}</p>}
      <div className="admin-form-actions"><button type="button" className="admin-secondary-button" onClick={close}>{t('cancel')}</button><button type="button" className="admin-primary-button danger" onClick={remove}>{t('meth.deleteYes')}</button></div></AdminModal>}
  </div>;
}
