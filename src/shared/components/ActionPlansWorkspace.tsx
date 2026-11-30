import { AlertTriangle, CalendarClock, ClipboardCheck, Coins, Plus, Save, Trash2, Users, X } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { costByCurrency, facilityGaps, newActionPlan, overdueSteps, planProgress, type FacilityGap } from '../services/action-plans';
import { getRecords, removeRecord, upsertRecord } from '../services/records';
import type { ActionPlan, ActionPlanStatus, Facility, User } from '../types';
import { EmptyState } from './EmptyState';
import './workflow.css';

const STATUSES: ActionPlanStatus[] = ['open', 'in-progress', 'done'];

function money(value: number, currency: string, language: string) {
  try { return new Intl.NumberFormat(language, { style: 'currency', currency, maximumFractionDigits: 0 }).format(value); } catch { return `${Math.round(value).toLocaleString(language)} ${currency}`; }
}
const day = (value: string, language: string) => new Date(`${value}T00:00:00`).toLocaleDateString(language, { day: 'numeric', month: 'short', year: 'numeric' });

/**
 * Living-wage gap cost (M17) and action plans (M16) for the facilities a user may see. Used by both portals; the
 * caller passes the facilities in scope. Saving goes through the shared repository, so the API checks every change.
 */
export function ActionPlansWorkspace({ user, facilities, canEdit }: { user: User; facilities: Facility[]; canEdit: boolean }) {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const [editing, setEditing] = useState<ActionPlan | null>(null);
  const [onlyGaps, setOnlyGaps] = useState(true);
  const facilityIds = new Set(facilities.map((item) => item.id));
  const suppliers = new Map(getRecords('suppliers').map((item) => [item.id, item]));
  const gaps = facilityGaps(facilities);
  const belowGaps = gaps.filter((gap) => gap.monthlyGapPerWorker > 0);
  const shownGaps = (onlyGaps ? belowGaps : gaps).sort((a, b) => b.monthlyGapPerWorker * b.workers - a.monthlyGapPerWorker * a.workers);
  const plans = getRecords('actionPlans').filter((plan) => facilityIds.has(plan.facilityId)).sort((a, b) => a.targetDate.localeCompare(b.targetDate));
  const planFor = (facilityId: string) => plans.find((plan) => plan.facilityId === facilityId && plan.status !== 'done') ?? plans.find((plan) => plan.facilityId === facilityId);
  const totals = costByCurrency(gaps);
  const lateSteps = plans.reduce((sum, plan) => sum + overdueSteps(plan).length, 0);
  const facilityName = (id: string) => facilities.find((item) => item.id === id)?.name ?? id;

  const startPlan = (gap: Pick<FacilityGap, 'facility' | 'report'>) => setEditing(newActionPlan(gap, user.id, t('plans.defaultTitle', { facility: gap.facility.name })));

  return <div className="plans-workspace">
    <div className="plans-kpis">
      <article className="plans-kpi"><span className="plans-kpi-icon rose"><AlertTriangle size={20} /></span><span>{t('plans.kpiBelow')}</span><strong>{belowGaps.length}<small> / {gaps.length}</small></strong><small>{t('plans.kpiBelowHint')}</small></article>
      <article className="plans-kpi"><span className="plans-kpi-icon amber"><Users size={20} /></span><span>{t('plans.kpiWorkers')}</span><strong>{belowGaps.reduce((sum, gap) => sum + gap.workers, 0).toLocaleString(language)}</strong><small>{t('plans.kpiWorkersHint')}</small></article>
      <article className="plans-kpi"><span className="plans-kpi-icon blue"><Coins size={20} /></span><span>{t('plans.kpiCost')}</span>{totals.length ? <div className="plans-kpi-costs">{totals.map((item) => <strong key={item.currency}>{money(item.annualCost, item.currency, language)}</strong>)}</div> : <strong>—</strong>}<small>{t('plans.kpiCostHint')}</small></article>
      <article className="plans-kpi"><span className="plans-kpi-icon green"><ClipboardCheck size={20} /></span><span>{t('plans.kpiPlans')}</span><strong>{plans.filter((plan) => plan.status !== 'done').length}<small> {t('plans.kpiActive')}</small></strong><small>{lateSteps ? t('plans.kpiLate', { count: lateSteps }) : t('plans.kpiOnTrack')}</small></article>
    </div>

    <section className="plans-card">
      <div className="plans-card-head"><div><h2>{t('plans.gapTitle')}</h2><p>{t('plans.gapHint')}</p></div>
        <label className="plans-toggle"><input type="checkbox" checked={onlyGaps} onChange={(event) => setOnlyGaps(event.target.checked)} />{t('plans.onlyBelow')}</label></div>
      {shownGaps.length === 0 ? <EmptyState variant="compact" icon={Coins} title={gaps.length ? t('plans.noGapTitle') : t('plans.noAssessedTitle')} description={gaps.length ? t('plans.noGapText') : t('plans.noAssessedText')} />
        : <div className="plans-table-wrap"><table className="plans-table"><thead><tr><th>{t('plans.facility')}</th><th>{t('plans.assessment')}</th><th className="num">{t('plans.gapPerWorker')}</th><th className="num">{t('plans.workers')}</th><th className="num">{t('plans.annualCost')}</th><th>{t('plans.plan')}</th></tr></thead>
          <tbody>{shownGaps.map((gap) => { const plan = planFor(gap.facility.id); return <tr key={gap.facility.id}>
            <td><strong>{gap.facility.name}</strong><small>{suppliers.get(gap.facility.supplierId)?.name} · {gap.facility.country}</small></td>
            <td><span className={`plans-pill ${gap.assessment.status}`}>{t(`plans.assessmentStates.${gap.assessment.status}`)}</span><small>{gap.assessment.gapPercent > 0 ? '+' : ''}{gap.assessment.gapPercent}%</small></td>
            <td className="num">{gap.monthlyGapPerWorker ? money(gap.monthlyGapPerWorker, gap.currency, language) : '—'}</td>
            <td className="num">{gap.workers.toLocaleString(language)}</td>
            <td className="num"><strong>{gap.annualCost ? money(gap.annualCost, gap.currency, language) : '—'}</strong></td>
            <td>{plan ? <button type="button" className="plans-link" onClick={() => setEditing(plan)}>{t(`plans.statuses.${plan.status}`)} · {planProgress(plan)}%</button>
              : canEdit && gap.monthlyGapPerWorker > 0 ? <button type="button" className="plans-link" onClick={() => startPlan(gap)}><Plus size={13} />{t('plans.create')}</button> : <span className="plans-muted">—</span>}</td>
          </tr>; })}</tbody></table></div>}
      <p className="plans-note">{t('plans.costNote')}</p>
    </section>

    {editing && <PlanEditor key={editing.id} plan={editing} facilityName={facilityName(editing.facilityId)} user={user} canEdit={canEdit} isNew={!plans.some((plan) => plan.id === editing.id)} onClose={() => setEditing(null)} />}

    <section className="plans-card">
      <div className="plans-card-head"><div><h2>{t('plans.listTitle')}</h2><p>{t('plans.listHint')}</p></div>
        {canEdit && facilities.length > 0 && <select className="plans-new-select" value="" aria-label={t('plans.createFor')} onChange={(event) => { const facility = facilities.find((item) => item.id === event.target.value); if (facility) startPlan({ facility, report: gaps.find((gap) => gap.facility.id === facility.id)?.report as FacilityGap['report'] }); }}>
          <option value="">{t('plans.createFor')}</option>{facilities.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>}</div>
      {plans.length === 0 ? <EmptyState variant="compact" icon={ClipboardCheck} title={t('plans.emptyTitle')} description={canEdit ? t('plans.emptyText') : t('plans.emptyTextReadOnly')} />
        : <div className="plans-grid">{plans.map((plan) => { const late = overdueSteps(plan); const progress = planProgress(plan); return <button type="button" key={plan.id} className={`plans-item${editing?.id === plan.id ? ' active' : ''}`} onClick={() => setEditing(plan)}>
          <span className="plans-item-top"><span className={`plans-pill plan-${plan.status}`}>{t(`plans.statuses.${plan.status}`)}</span>{late.length > 0 && <span className="plans-pill late">{t('plans.lateSteps', { count: late.length })}</span>}</span>
          <strong>{plan.title}</strong>
          <small>{facilityName(plan.facilityId)}</small>
          <span className="plans-progress" aria-label={t('plans.progress', { percent: progress })}><i style={{ width: `${progress}%` }} /></span>
          <span className="plans-item-foot"><CalendarClock size={13} />{t('plans.target', { date: day(plan.targetDate, language) })}<span>{t('plans.stepsDone', { done: plan.steps.filter((step) => step.done).length, total: plan.steps.length })}</span></span>
        </button>; })}</div>}
    </section>
  </div>;
}

function PlanEditor({ plan, facilityName, user, canEdit, isNew, onClose }: { plan: ActionPlan; facilityName: string; user: User; canEdit: boolean; isNew: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<ActionPlan>(() => structuredClone(plan));
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const set = <K extends keyof ActionPlan>(key: K, value: ActionPlan[K]) => setDraft((current) => ({ ...current, [key]: value }));
  const setStep = (index: number, change: Partial<ActionPlan['steps'][number]>) => setDraft((current) => ({ ...current, steps: current.steps.map((step, i) => (i === index ? { ...step, ...change } : step)) }));
  const addStep = () => setDraft((current) => ({ ...current, steps: [...current.steps, { id: `${current.id}-step-${Date.now().toString(36)}`, text: '', owner: '', dueDate: current.targetDate, done: false }] }));
  const log = (summary: string) => { const now = new Date().toISOString(); upsertRecord('activityLogs', { id: `activity-${draft.id}-${Date.now().toString(36)}`, actorId: user.id, action: 'action-plan-updated', entityType: 'action-plan', entityId: draft.id, summary, createdAt: now }); };

  const save = () => {
    const steps = draft.steps.map((step) => ({ ...step, text: step.text.trim(), owner: step.owner.trim() })).filter((step) => step.text);
    if (!draft.title.trim()) { setError(t('plans.errorTitle')); return; }
    if (!draft.targetDate) { setError(t('plans.errorDate')); return; }
    if (steps.some((step) => !step.dueDate)) { setError(t('plans.errorStepDate')); return; }
    const notes = draft.notes?.trim();
    const { notes: _old, ...rest } = draft; void _old;
    const record: ActionPlan = { ...rest, title: draft.title.trim(), steps, updatedAt: new Date().toISOString(), ...(notes ? { notes } : {}) };
    if (!upsertRecord('actionPlans', record)) { setError(t('plans.errorSave')); return; }
    log(`${isNew ? t('plans.logCreated') : t('plans.logUpdated')}: ${facilityName}`);
    onClose();
  };
  const remove = () => {
    if (!removeRecord('actionPlans', plan.id)) { setError(t('plans.errorSave')); return; }
    log(`${t('plans.logDeleted')}: ${facilityName}`);
    onClose();
  };
  const readOnly = !canEdit;

  return <section className="plans-card plans-editor" aria-label={t('plans.editorTitle')}>
    <div className="plans-card-head"><div><h2>{isNew ? t('plans.newTitle') : t('plans.editorTitle')}</h2><p>{facilityName}</p></div><button type="button" className="icon-button" onClick={onClose} aria-label={t('plans.close')}><X size={18} /></button></div>
    <div className="plans-form">
      <label className="plans-field wide"><span>{t('plans.title')}</span><input value={draft.title} onChange={(event) => set('title', event.target.value)} disabled={readOnly} maxLength={200} /></label>
      <label className="plans-field"><span>{t('plans.status')}</span><select value={draft.status} onChange={(event) => set('status', event.target.value as ActionPlanStatus)} disabled={readOnly}>{STATUSES.map((status) => <option key={status} value={status}>{t(`plans.statuses.${status}`)}</option>)}</select></label>
      <label className="plans-field"><span>{t('plans.targetDate')}</span><input type="date" value={draft.targetDate} onChange={(event) => set('targetDate', event.target.value)} disabled={readOnly} /></label>
      <label className="plans-field wide"><span>{t('plans.notes')}</span><textarea rows={2} value={draft.notes ?? ''} onChange={(event) => set('notes', event.target.value)} disabled={readOnly} maxLength={4000} /></label>
    </div>
    <h3 className="plans-steps-title">{t('plans.steps')}</h3>
    {draft.steps.length === 0 && <p className="plans-muted">{t('plans.noSteps')}</p>}
    <ol className="plans-steps">{draft.steps.map((step, index) => <li key={step.id} className={step.done ? 'done' : ''}>
      <label className="plans-check"><input type="checkbox" checked={step.done} onChange={(event) => setStep(index, { done: event.target.checked })} disabled={readOnly} /><span className="sr-only">{t('plans.stepDone')}</span></label>
      <input className="plans-step-text" value={step.text} placeholder={t('plans.stepPlaceholder')} aria-label={t('plans.stepText')} onChange={(event) => setStep(index, { text: event.target.value })} disabled={readOnly} maxLength={500} />
      <input className="plans-step-owner" value={step.owner} placeholder={t('plans.ownerPlaceholder')} aria-label={t('plans.owner')} onChange={(event) => setStep(index, { owner: event.target.value })} disabled={readOnly} maxLength={200} />
      <input className="plans-step-date" type="date" value={step.dueDate} aria-label={t('plans.dueDate')} onChange={(event) => setStep(index, { dueDate: event.target.value })} disabled={readOnly} />
      {!readOnly && <button type="button" className="icon-button" aria-label={t('plans.removeStep')} onClick={() => setDraft((current) => ({ ...current, steps: current.steps.filter((_, i) => i !== index) }))}><Trash2 size={15} /></button>}
    </li>)}</ol>
    {error && <p className="plans-error" role="alert">{error}</p>}
    {!readOnly && <div className="plans-actions">
      <button type="button" className="secondary-button" onClick={addStep}><Plus size={15} />{t('plans.addStep')}</button>
      <span className="plans-spacer" />
      {!isNew && (confirmDelete
        ? <><span className="plans-muted">{t('plans.deleteConfirm')}</span><button type="button" className="secondary-button danger" onClick={remove}>{t('plans.deleteYes')}</button><button type="button" className="secondary-button" onClick={() => setConfirmDelete(false)}>{t('cancel')}</button></>
        : <button type="button" className="secondary-button danger" onClick={() => setConfirmDelete(true)}><Trash2 size={15} />{t('plans.delete')}</button>)}
      <button type="button" className="primary-button" onClick={save}><Save size={15} />{t('plans.save')}</button>
    </div>}
  </section>;
}
