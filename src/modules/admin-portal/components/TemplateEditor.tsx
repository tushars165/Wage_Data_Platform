import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { restrictToParentElement, restrictToVerticalAxis } from '@dnd-kit/modifiers';
import { CSS } from '@dnd-kit/utilities';
import { CheckCircle2, ChevronRight, Eye, EyeOff, GripVertical, Plus, Trash2, TriangleAlert } from 'lucide-react';
import type { TFunction } from 'i18next';
import { MAX_CATEGORIES, MAX_DOCUMENTS, MAX_SECTIONS, type MeasureUnit } from '../../../shared/measures';
import { TemplatePreview } from './TemplatePreview';
import { addCategory, addDocument, addQuestion, addSection, fromEditor, moveCategoryTo, moveDocumentTo, moveQuestionTo, moveSectionTo, orderedQuestions, removeCategory, removeDocument, removeQuestion, removeSection, toEditor, updateCategory, updateDocument, updateQuestion, updateSection, type EQuestion, type EState } from '../services/template-editor-model';
import { draftIssues, validateDraftFields, type TemplateDraft } from '../services/template.service';
import { FieldError } from './FieldError';

interface Props { initial: TemplateDraft; draftId?: string; t: TFunction; error: string; onSave: (draft: TemplateDraft) => void; onCancel: () => void; }
const UNITS: MeasureUnit[] = ['count', 'hours', 'currency'];
const SHOWN_ISSUES = 8;
const BLOCKING = ['noCategories', 'noSections', 'emptySection', 'badCategoryId', 'badSectionId', 'badMeasureId', 'duplicateId'];

/** One small icon button, used for delete. */
function IconButton({ label, onClick, disabled, danger, children }: { label: string; onClick: () => void; disabled?: boolean; danger?: boolean; children: ReactNode }) {
  return <button type="button" className={`qe-icon${danger ? ' is-danger' : ''}`} title={label} aria-label={label} disabled={disabled} onClick={(event) => { event.stopPropagation(); onClick(); }}>{children}</button>;
}

/** A row that can be dragged by its handle (mouse, touch, or keyboard: focus the handle, press Space, use the arrow keys, press Space again). */
function Sortable({ id, label, className = '', children }: { id: string; label: string; className?: string; children: (handle: ReactNode) => ReactNode }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id });
  const style: CSSProperties = { transform: CSS.Transform.toString(transform), transition, ...(isDragging ? { position: 'relative', zIndex: 20 } : {}) };
  const handle = <button type="button" ref={setActivatorNodeRef} className="qe-handle" title={label} aria-label={label} {...attributes} {...listeners} onClick={(event) => event.stopPropagation()}><GripVertical size={16} /></button>;
  return <div ref={setNodeRef} style={style} className={`${className}${isDragging ? ' is-dragging' : ''}`}>{children(handle)}</div>;
}

/** One drag-and-drop list. Rows can only move up and down inside their own list. */
function SortableList({ ids, onMove, onStart, instructions, children }: { ids: string[]; onMove: (from: number, to: number) => void; onStart?: (id: string) => void; instructions: string; children: ReactNode }) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const end = ({ active, over }: DragEndEvent) => { if (over && active.id !== over.id) onMove(ids.indexOf(String(active.id)), ids.indexOf(String(over.id))); };
  return <DndContext sensors={sensors} collisionDetection={closestCenter} modifiers={[restrictToVerticalAxis, restrictToParentElement]} accessibility={{ screenReaderInstructions: { draggable: instructions } }} onDragStart={({ active }) => onStart?.(String(active.id))} onDragEnd={end}>
    <SortableContext items={ids} strategy={verticalListSortingStrategy}>{children}</SortableContext></DndContext>;
}

/**
 * Build a template. Sections and questions are collapsible rows so a long form stays readable.
 * Problems are listed live and flagged on the rows they belong to; a draft with problems can be saved, but not published.
 */
export function TemplateEditor({ initial, draftId, t, error, onSave, onCancel }: Props) {
  const [state, setState] = useState<EState>(() => toEditor(initial));
  const [open, setOpen] = useState<Set<string>>(() => new Set(state.sections.slice(0, 1).map((section) => section.uid)));
  const [submitted, setSubmitted] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const draft = useMemo(() => fromEditor(state), [state]);
  const fieldErrors = submitted ? validateDraftFields(draft, draftId) : {};
  const issues = useMemo(() => draftIssues(draft), [draft]);
  const startJson = useRef(JSON.stringify(draft));
  const dirty = JSON.stringify(draft) !== startJson.current;
  useEffect(() => { if (!dirty) return undefined; const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); }; window.addEventListener('beforeunload', warn); return () => window.removeEventListener('beforeunload', warn); }, [dirty]);
  const cancel = () => { if (!dirty || window.confirm(t('quest.discardConfirm') as string)) onCancel(); };
  const flagged = useMemo(() => new Set(issues.flatMap((issue) => [issue.params?.id, issue.params?.ref].filter((value): value is string => typeof value === 'string'))), [issues]);
  const catalogue = useMemo(() => ({ id: 'preview', name: draft.name, version: draft.version, illustrative: false, categories: draft.categories, sections: draft.sections, measures: draft.measures }), [draft]);
  const canPreview = issues.every((issue) => !BLOCKING.includes(issue.key));
  const labelOf = (question: EQuestion) => question.labelEn.trim() || question.id;

  const toggle = (uid: string, force?: boolean) => setOpen((current) => { const next = new Set(current); const want = force ?? !next.has(uid); if (want) next.add(uid); else next.delete(uid); return next; });
  const change = (next: EState) => setState(next);
  const save = () => { setSubmitted(true); if (Object.keys(validateDraftFields(draft, draftId)).length === 0) onSave(draft); };
  const issueText = (issue: { key: string; params?: Record<string, string | number> }) => t(`quest.issue.${issue.key}`, issue.params) as string;
  const tx = (key: string, options?: Record<string, unknown>) => t(key, options) as string;
  const dndText = tx('quest.dndInstructions');

  const field = (label: string, control: ReactNode, hint?: string, problem?: ReactNode, className = '') => <label className={`qe-field ${className}`}><span>{label}</span>{control}{hint && <small className="field-hint">{hint}</small>}{problem}</label>;

  const formulaText = (question: EQuestion) => {
    if (question.kind !== 'computed') return '';
    const names = new Map(orderedQuestions(state).map((item) => [item.id, labelOf(item)]));
    const parts = [...question.add.map((id) => `+ ${names.get(id) ?? id}`), ...question.subtract.map((id) => `− ${names.get(id) ?? id}`)];
    return parts.length ? `= ${parts.join(' ').replace(/^\+ /, '')}` : tx('quest.formulaEmpty');
  };

  const questionRow = (question: EQuestion, si: number) => {
    const qi = state.sections[si]!.questions.findIndex((item) => item.uid === question.uid);
    const expanded = open.has(question.uid);
    const earlier = orderedQuestions(state).slice(0, orderedQuestions(state).findIndex((item) => item.uid === question.uid));
    const patch = (value: Partial<EQuestion>) => change(updateQuestion(state, si, qi, value));
    const pick = (list: 'add' | 'subtract', id: string) => patch({ [list]: question[list].includes(id) ? question[list].filter((item) => item !== id) : [...question[list], id] });
    const problem = flagged.has(question.id);
    return <Sortable key={question.uid} id={question.uid} label={tx('quest.dragHandle')} className={`qe-q${expanded ? ' is-open' : ''}${problem ? ' has-problem' : ''}`}>{(handle) => <>
      <div className="qe-q-head" role="button" tabIndex={0} aria-expanded={expanded} onClick={() => toggle(question.uid)} onKeyDown={(event) => { if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); toggle(question.uid); } }}>
        {handle}<ChevronRight size={15} className="qe-chevron" aria-hidden="true" />
        <div className="qe-q-title"><strong>{labelOf(question)}</strong>{question.kind === 'computed' ? <small className="qe-formula-line">{formulaText(question)}</small> : <small className="qe-id">{question.id}</small>}</div>
        <div className="qe-badges"><span className={`qe-badge ${question.kind}`}>{tx(question.kind === 'input' ? 'quest.badgeTyped' : 'quest.badgeCalculated')}</span><span className="qe-badge">{tx(`quest.unit_${question.unit}`)}</span><span className="qe-badge subtle">{tx(question.perCategory ? 'quest.badgePerCategory' : 'quest.badgeFacility')}</span></div>
        {problem && <TriangleAlert size={15} className="qe-warn" aria-label={tx('quest.hasProblem')} />}
        <div className="qe-actions"><IconButton label={`${tx('bench.delete')} ${labelOf(question)}`} danger onClick={() => change(removeQuestion(state, si, qi))}><Trash2 size={14} /></IconButton></div>
      </div>
      {expanded && <div className="qe-q-body">
        <div className="qe-grid cols-3">
          {field(tx('quest.labelEn'), <input value={question.labelEn} maxLength={120} autoFocus={!question.labelEn} onChange={(event) => patch({ labelEn: event.target.value })} />)}
          {field(tx('quest.labelZh'), <input value={question.labelZh} maxLength={120} onChange={(event) => patch({ labelZh: event.target.value })} />)}
          {field(tx('quest.qId'), <input className="mono" value={question.id} maxLength={32} onChange={(event) => patch({ id: event.target.value })} />, tx('quest.idHint'))}
          {field(tx('quest.kind'), <select value={question.kind} onChange={(event) => patch({ kind: event.target.value as EQuestion['kind'] })}><option value="input">{tx('quest.kindInput')}</option><option value="computed">{tx('quest.kindComputed')}</option></select>)}
          {field(tx('quest.unit'), <select value={question.unit} onChange={(event) => patch({ unit: event.target.value as EQuestion['unit'] })}>{UNITS.map((unit) => <option key={unit} value={unit}>{tx(`quest.unit_${unit}`)}</option>)}</select>)}
          {question.kind === 'input' ? field(tx('quest.max'), <input inputMode="decimal" value={question.max} placeholder={tx('quest.maxPlaceholder')} onChange={(event) => patch({ max: event.target.value })} />) : <span />}
        </div>
        <label className="qe-switch"><input type="checkbox" checked={question.perCategory} onChange={(event) => patch({ perCategory: event.target.checked })} /><span className="qe-track" aria-hidden="true" /><span>{tx('quest.perCategory')}</span></label>
        {question.kind === 'computed' && <div className="qe-formula"><div><strong>{tx('quest.formula')}</strong><p className="field-hint">{tx('quest.formulaHint')}</p></div>
          {earlier.length === 0 ? <p className="field-hint">{tx('quest.formulaNone')}</p> : (['add', 'subtract'] as const).map((list) => <div className="qe-formula-list" key={list}><span className={`qe-sign ${list}`}>{list === 'add' ? '+' : '−'}</span><div className="qe-chips" role="group" aria-label={tx(list === 'add' ? 'quest.formulaAdd' : 'quest.formulaSubtract')}>
            {earlier.map((item) => <label key={item.uid} className={question[list].includes(item.id) ? 'on' : ''}><input type="checkbox" checked={question[list].includes(item.id)} onChange={() => pick(list, item.id)} />{labelOf(item)}</label>)}</div></div>)}</div>}
      </div>}
    </>}</Sortable>;
  };

  if (previewing) return <div className="qe">
    <div className="qe-card"><p className="field-hint">{tx('quest.previewHint')}</p>{canPreview ? <TemplatePreview key={JSON.stringify(draft)} catalogue={catalogue} /> : <p className="admin-form-error">{tx('quest.previewBlocked')}</p>}</div>
    <div className="qe-bar"><button type="button" className="admin-secondary-button" onClick={() => setPreviewing(false)}><EyeOff size={15} />{tx('quest.backToEditing')}</button></div>
  </div>;

  return <div className="qe">
    <section className="qe-card"><header className="qe-card-head"><h3>{tx('quest.basics')}</h3></header>
      <div className="qe-grid cols-3">
        {field(tx('meth.version'), <input className="mono" value={state.version} maxLength={11} aria-invalid={fieldErrors.version ? true : undefined} onChange={(event) => change({ ...state, version: event.target.value })} />, tx('quest.versionHint'), <FieldError name="version" message={fieldErrors.version} t={t} />)}
        {field(tx('quest.name'), <input value={state.name} maxLength={80} aria-invalid={fieldErrors.name ? true : undefined} onChange={(event) => change({ ...state, name: event.target.value })} />, undefined, <FieldError name="name" message={fieldErrors.name} t={t} />)}
        {field(tx('quest.notes'), <input value={state.notes} maxLength={240} onChange={(event) => change({ ...state, notes: event.target.value })} />, tx('quest.notesHint'))}
      </div></section>

    <section className="qe-card"><header className="qe-card-head"><div><h3>{tx('quest.categoriesTitle')}<span className="qe-count">{state.categories.length}</span></h3><p className="field-hint">{tx('quest.categoriesHint', { max: MAX_CATEGORIES })}</p></div></header>
      <div className="qe-table" role="table"><div className="qe-table-head" role="row"><span /><span>{tx('quest.qId')}</span><span>{tx('quest.labelEn')}</span><span>{tx('quest.labelZh')}</span><span /></div>
        <div className="qe-sortable">
          <SortableList ids={state.categories.map((item) => item.uid)} instructions={dndText} onMove={(from, to) => change(moveCategoryTo(state, from, to))}>
            {state.categories.map((category, ci) => <Sortable key={category.uid} id={category.uid} label={tx('quest.dragHandle')} className="qe-table-row">{(handle) => <>
              {handle}
              <input className="mono" aria-label={tx('quest.qId')} value={category.id} maxLength={24} onChange={(event) => change(updateCategory(state, ci, { id: event.target.value.toLowerCase() }))} />
              <input aria-label={tx('quest.labelEn')} value={category.labelEn} maxLength={60} onChange={(event) => change(updateCategory(state, ci, { labelEn: event.target.value }))} />
              <input aria-label={tx('quest.labelZh')} value={category.labelZh} maxLength={60} onChange={(event) => change(updateCategory(state, ci, { labelZh: event.target.value }))} />
              <div className="qe-actions"><IconButton label={`${tx('bench.delete')} ${category.id}`} danger onClick={() => change(removeCategory(state, ci))}><Trash2 size={14} /></IconButton></div></>}</Sortable>)}
          </SortableList></div></div>
      <button type="button" className="qe-add" disabled={state.categories.length >= MAX_CATEGORIES} onClick={() => change(addCategory(state))}><Plus size={15} />{tx('quest.addCategory')}</button></section>

    <section className="qe-card"><header className="qe-card-head"><div><h3>{tx('quest.documentsTitle')}<span className="qe-count">{state.documents.length}</span></h3><p className="field-hint">{tx('quest.documentsHint', { max: MAX_DOCUMENTS })}</p></div></header>
      {state.documents.length > 0 && <div className="qe-table qe-docs" role="table"><div className="qe-table-head" role="row"><span /><span>{tx('quest.qId')}</span><span>{tx('quest.labelEn')}</span><span>{tx('quest.labelZh')}</span><span>{tx('quest.docRequired')}</span><span /></div>
        <div className="qe-sortable">
          <SortableList ids={state.documents.map((item) => item.uid)} instructions={dndText} onMove={(from, to) => change(moveDocumentTo(state, from, to))}>
            {state.documents.map((doc, di) => <Sortable key={doc.uid} id={doc.uid} label={tx('quest.dragHandle')} className="qe-table-row">{(handle) => <>
              {handle}
              <input className="mono" aria-label={tx('quest.qId')} value={doc.id} maxLength={32} onChange={(event) => change(updateDocument(state, di, { id: event.target.value.toLowerCase() }))} />
              <input aria-label={tx('quest.labelEn')} value={doc.labelEn} maxLength={60} onChange={(event) => change(updateDocument(state, di, { labelEn: event.target.value }))} />
              <input aria-label={tx('quest.labelZh')} value={doc.labelZh} maxLength={60} onChange={(event) => change(updateDocument(state, di, { labelZh: event.target.value }))} />
              <label className="qe-switch qe-switch-cell"><input type="checkbox" checked={doc.required} aria-label={`${tx('quest.docRequired')}: ${doc.labelEn || doc.id}`} onChange={(event) => change(updateDocument(state, di, { required: event.target.checked }))} /><span className="qe-track" aria-hidden="true" /></label>
              <div className="qe-actions"><IconButton label={`${tx('bench.delete')} ${doc.labelEn || doc.id}`} danger onClick={() => change(removeDocument(state, di))}><Trash2 size={14} /></IconButton></div></>}</Sortable>)}
          </SortableList></div></div>}
      {state.documents.length === 0 && <p className="qe-empty">{tx('quest.documentsEmpty')}</p>}
      <button type="button" className="qe-add" disabled={state.documents.length >= MAX_DOCUMENTS} onClick={() => change(addDocument(state))}><Plus size={15} />{tx('quest.addDocument')}</button></section>

    <div className="qe-sections-head"><div><h3>{tx('quest.sectionsTitle')}<span className="qe-count">{state.sections.length}</span></h3><p className="field-hint">{tx('quest.dragHint')}</p></div>
      <div><button type="button" className="qe-link" onClick={() => setOpen(new Set([...state.sections.map((s) => s.uid), ...orderedQuestions(state).map((q) => q.uid)]))}>{tx('quest.expandAll')}</button><button type="button" className="qe-link" onClick={() => setOpen(new Set())}>{tx('quest.collapseAll')}</button></div></div>

    <div className="qe-sortable qe-sections">
      <SortableList ids={state.sections.map((item) => item.uid)} instructions={dndText} onStart={(uid) => toggle(uid, false)} onMove={(from, to) => change(moveSectionTo(state, from, to))}>
        {state.sections.map((section, si) => { const expanded = open.has(section.uid); const sectionProblem = flagged.has(section.id);
          return <Sortable key={section.uid} id={section.uid} label={tx('quest.dragHandle')} className={`qe-card qe-section${expanded ? ' is-open' : ''}${sectionProblem ? ' has-problem' : ''}`}>{(handle) => <>
            <div className="qe-section-head" role="button" tabIndex={0} aria-expanded={expanded} onClick={() => toggle(section.uid)} onKeyDown={(event) => { if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); toggle(section.uid); } }}>
              {handle}<ChevronRight size={16} className="qe-chevron" aria-hidden="true" /><span className="qe-num">{si + 1}</span>
              <div className="qe-section-title"><strong>{section.titleEn.trim() || section.id}</strong><small>{tx('quest.questionCount', { count: section.questions.length })}</small></div>
              {sectionProblem && <TriangleAlert size={15} className="qe-warn" aria-label={tx('quest.hasProblem')} />}
              <div className="qe-actions"><IconButton label={`${tx('bench.delete')} ${section.id}`} danger onClick={() => change(removeSection(state, si))}><Trash2 size={14} /></IconButton></div></div>
            {expanded && <div className="qe-section-body">
              <div className="qe-grid cols-3 qe-panel">
                {field(tx('quest.titleEn'), <input value={section.titleEn} maxLength={80} onChange={(event) => change(updateSection(state, si, { titleEn: event.target.value }))} />)}
                {field(tx('quest.titleZh'), <input value={section.titleZh} maxLength={80} onChange={(event) => change(updateSection(state, si, { titleZh: event.target.value }))} />)}
                {field(tx('quest.qId'), <input className="mono" value={section.id} maxLength={24} onChange={(event) => change(updateSection(state, si, { id: event.target.value }))} />)}
                {field(tx('quest.hintEn'), <input value={section.hintEn} maxLength={200} onChange={(event) => change(updateSection(state, si, { hintEn: event.target.value }))} />)}
                {field(tx('quest.hintZh'), <input value={section.hintZh} maxLength={200} onChange={(event) => change(updateSection(state, si, { hintZh: event.target.value }))} />)}</div>
              <div className="qe-questions qe-sortable">{section.questions.length === 0 ? <p className="qe-empty">{tx('quest.sectionEmpty')}</p>
                : <SortableList ids={section.questions.map((item) => item.uid)} instructions={dndText} onMove={(from, to) => change(moveQuestionTo(state, si, from, to))}>{section.questions.map((question) => questionRow(question, si))}</SortableList>}</div>
              <button type="button" className="qe-add" onClick={() => { const next = addQuestion(state, si); change(next); const fresh = next.sections[si]?.questions.at(-1); if (fresh) toggle(fresh.uid, true); }}><Plus size={15} />{tx('quest.addQuestion')}</button></div>}
          </>}</Sortable>; })}
      </SortableList></div>
    <button type="button" className="qe-add qe-add-section" disabled={state.sections.length >= MAX_SECTIONS} onClick={() => { const next = addSection(state); change(next); const fresh = next.sections.at(-1); if (fresh) toggle(fresh.uid, true); }}><Plus size={15} />{tx('quest.addSection')}</button>

    {issues.length > 0 && <section className="qe-issues" role="status"><header><TriangleAlert size={16} aria-hidden="true" /><strong>{tx('quest.issuesTitle', { count: issues.length })}</strong></header><p className="field-hint">{tx('quest.issuesHint')}</p>
      <ul>{issues.slice(0, SHOWN_ISSUES).map((issue, i) => <li key={i}>{issueText(issue)}</li>)}</ul>{issues.length > SHOWN_ISSUES && <small>{tx('quest.moreIssues', { count: issues.length - SHOWN_ISSUES })}</small>}</section>}
    {error && <p className="admin-form-error" role="alert">{error}</p>}
    <div className="qe-bar"><span className={`qe-status${issues.length ? ' has-issues' : ' ready'}`} role="status">{issues.length ? <TriangleAlert size={15} aria-hidden="true" /> : <CheckCircle2 size={15} aria-hidden="true" />}{issues.length ? tx('quest.statusIssues', { count: issues.length }) : tx('quest.statusReady')}</span>
      {dirty && <span className="qe-unsaved">{tx('quest.unsaved')}</span>}
      <button type="button" className="admin-secondary-button" onClick={() => setPreviewing(true)}><Eye size={15} />{tx('quest.preview')}</button>
      <button type="button" className="admin-secondary-button" onClick={cancel}>{tx('cancel')}</button><button type="button" className="admin-primary-button" onClick={save}>{tx('meth.saveDraft')}</button></div>
  </div>;
}
