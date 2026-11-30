import { useMemo, useState } from 'react';
import { ArrowLeft, FileSearch } from 'lucide-react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useSession } from '../../../app/providers/SessionProvider';
import { getRecords } from '../../../shared/services/records';
import { AdminEmptyState, AdminPageHeader } from '../components/AdminPrimitives';
import { TemplateEditor } from '../components/TemplateEditor';
import { defaultDocuments, draftFromCatalogue, getTemplateRows, saveTemplateDraft, suggestTemplateVersion, type TemplateDraft } from '../services/template.service';
import '../i18n';
import '../admin-portal.css';

interface EditorSource { draft: TemplateDraft; basedOn?: string; }
const LIST = '/admin/templates';

/**
 * The template editor as its own page.
 * `/new?from=0.1.0` starts a copy of that version, `/new` with router state starts from an imported JSON draft, and `/:id` edits a saved draft.
 */
export function AdminTemplateEditorPage() {
  const { t } = useTranslation('admin');
  const { user } = useSession();
  const navigate = useNavigate();
  const location = useLocation();
  const { id } = useParams();
  const [params] = useSearchParams();
  const [error, setError] = useState('');

  const source = useMemo((): EditorSource | null => {
    if (id) {
      const record = getRecords('templateVersions').find((item) => item.id === id);
      if (!record || record.status !== 'draft') return null;
      return { draft: { version: record.version, name: record.name, notes: record.notes, categories: record.categories, sections: record.sections, measures: record.measures, documents: record.documents ?? defaultDocuments() }, ...(record.basedOnVersion ? { basedOn: record.basedOnVersion } : {}) };
    }
    const imported = (location.state as { draft?: TemplateDraft } | null)?.draft;
    if (imported) return { draft: imported };
    const from = params.get('from');
    const row = from ? getTemplateRows().find((item) => item.version === from) : undefined;
    return row ? { draft: draftFromCatalogue(row.catalogue, suggestTemplateVersion(), row.builtIn ? '' : row.name), basedOn: row.version } : null;
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!source) return <div className="admin-page"><AdminPageHeader title={t('quest.title')} subtitle={t('quest.intro')} />
    <section className="admin-card"><AdminEmptyState icon={FileSearch} text={t('quest.notFound')} description={t('quest.notFoundDesc')} action={<Link className="admin-primary-button" to={LIST}>{t('quest.back')}</Link>} /></section></div>;

  const save = (draft: TemplateDraft) => {
    if (!user) return;
    const result = saveTemplateDraft(user, draft, { ...(id ? { id } : {}), ...(source.basedOn ? { basedOnVersion: source.basedOn } : {}) });
    if (!result.ok) { setError(t(result.error)); return; }
    navigate(LIST, { state: { notice: id ? 'quest.draftUpdated' : 'quest.draftCreated' } });
  };

  return <div className="admin-page qe-page">
    <Link className="qe-back" to={LIST}><ArrowLeft size={15} />{t('quest.back')}</Link>
    <AdminPageHeader title={t(id ? 'quest.editDraft' : 'quest.newDraft')} subtitle={source.basedOn ? t('meth.basedOn', { version: source.basedOn }) : t('quest.intro')} />
    <TemplateEditor key={id ?? 'new'} initial={source.draft} {...(id ? { draftId: id } : {})} t={t} error={error} onSave={save} onCancel={() => navigate(LIST)} />
  </div>;
}
