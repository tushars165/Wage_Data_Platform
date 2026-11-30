import type { DocumentRequirement, MeasureCategory, MeasureDef, MeasureSection } from '../../../shared/measures';
import type { TemplateDraft } from './template.service';

/**
 * The editor works on sections that contain their questions, which is how an admin thinks about a form.
 * A saved template is flat (sections, then questions in calculation order); these functions convert between the two.
 * Everything here is pure, so each edit returns a new state.
 */
/** `uid` is editor-only: it keeps a row's identity (and whether it is expanded) when its id changes or it is moved. It is never saved. */
export interface EQuestion { uid: string; id: string; labelEn: string; labelZh: string; kind: 'input' | 'computed'; unit: MeasureDef['unit']; perCategory: boolean; max: string; add: string[]; subtract: string[]; }
export interface ESection { uid: string; id: string; titleEn: string; titleZh: string; hintEn: string; hintZh: string; questions: EQuestion[]; }
export interface ECategory { uid: string; id: string; labelEn: string; labelZh: string; }
export interface EDocument { uid: string; id: string; labelEn: string; labelZh: string; required: boolean; }
export interface EState { version: string; name: string; notes: string; categories: ECategory[]; documents: EDocument[]; sections: ESection[]; }

const ZH = 'zh-CN';
let uidCounter = 0;
const nextUid = (): string => `e${(uidCounter += 1)}`;

export function toEditor(draft: TemplateDraft): EState {
  const question = (def: MeasureDef): EQuestion => ({ uid: nextUid(), id: def.id, labelEn: def.labels?.en ?? '', labelZh: def.labels?.[ZH] ?? '', kind: def.kind, unit: def.unit, perCategory: def.perCategory, max: def.max === undefined ? '' : String(def.max), add: [...(def.formula?.add ?? [])], subtract: [...(def.formula?.subtract ?? [])] });
  return {
    version: draft.version, name: draft.name, notes: draft.notes,
    documents: draft.documents.map((doc) => ({ uid: nextUid(), id: doc.id, labelEn: doc.label?.en ?? '', labelZh: doc.label?.[ZH] ?? '', required: doc.required })),
    categories: draft.categories.map((category) => ({ uid: nextUid(), id: category.id, labelEn: category.label?.en ?? '', labelZh: category.label?.[ZH] ?? '' })),
    sections: draft.sections.map((section) => ({ uid: nextUid(), id: section.id, titleEn: section.title?.en ?? '', titleZh: section.title?.[ZH] ?? '', hintEn: section.hint?.en ?? '', hintZh: section.hint?.[ZH] ?? '', questions: draft.measures.filter((def) => def.section === section.id).map(question) })),
  };
}

const text = (en: string, zh: string): Record<string, string> | undefined => {
  const result: Record<string, string> = {};
  if (en.trim()) result.en = en.trim();
  if (zh.trim()) result[ZH] = zh.trim();
  return Object.keys(result).length ? result : undefined;
};

export function fromEditor(state: EState): TemplateDraft {
  const categories: MeasureCategory[] = state.categories.map((item) => { const label = text(item.labelEn, item.labelZh); return { id: item.id, ...(label ? { label } : {}) }; });
  const sections: MeasureSection[] = state.sections.map((item) => { const title = text(item.titleEn, item.titleZh); const hint = text(item.hintEn, item.hintZh); return { id: item.id, ...(title ? { title } : {}), ...(hint ? { hint } : {}) }; });
  const measures: MeasureDef[] = state.sections.flatMap((section) => section.questions.map((item): MeasureDef => {
    const labels = text(item.labelEn, item.labelZh);
    const max = Number(item.max);
    return { id: item.id, section: section.id, kind: item.kind, unit: item.unit, labelKey: `measures.${item.id}`, perCategory: item.perCategory, ...(labels ? { labels } : {}), ...(item.kind === 'input' && item.max.trim() !== '' && Number.isFinite(max) ? { max } : {}),
      ...(item.kind === 'computed' ? { formula: { add: item.add, ...(item.subtract.length ? { subtract: item.subtract } : {}) } } : {}) };
  }));
  const documents: DocumentRequirement[] = state.documents.map((item) => { const label = text(item.labelEn, item.labelZh); return { id: item.id, required: item.required, ...(label ? { label } : {}) }; });
  return { version: state.version, name: state.name, notes: state.notes, categories, sections, measures, documents };
}

/** Questions in calculation order: the order a formula may refer back to. */
export const orderedQuestions = (state: EState): EQuestion[] => state.sections.flatMap((section) => section.questions);

const camel = (label: string): string => {
  const words = label.normalize('NFKD').replace(/[^A-Za-z0-9 ]+/g, ' ').trim().split(/\s+/).filter(Boolean);
  const joined = words.map((word, index) => (index === 0 ? word.toLowerCase() : word[0]!.toUpperCase() + word.slice(1).toLowerCase())).join('');
  return /^[a-z]/.test(joined) ? joined.slice(0, 32) : '';
};

/** A free id based on `base`: `base`, `base2`, `base3`... */
export function uniqueId(base: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  if (!used.has(base)) return base;
  let n = 2;
  while (used.has(`${base}${n}`)) n += 1;
  return `${base}${n}`;
}

const allIds = (state: EState): string[] => [...orderedQuestions(state).map((item) => item.id)];
const referenced = (state: EState, id: string): boolean => orderedQuestions(state).some((item) => item.add.includes(id) || item.subtract.includes(id));
const placeholder = /^(question|section|category|document)\d+$/;

/** Change a question's id and rewrite every formula that uses it, so a rename never breaks a calculation. */
export function renameQuestion(state: EState, oldId: string, newId: string): EState {
  const swap = (ids: string[]) => ids.map((id) => (id === oldId ? newId : id));
  return { ...state, sections: state.sections.map((section) => ({ ...section, questions: section.questions.map((item) => ({ ...item, id: item.id === oldId ? newId : item.id, add: swap(item.add), subtract: swap(item.subtract) })) })) };
}

export function updateQuestion(state: EState, sectionIndex: number, questionIndex: number, patch: Partial<EQuestion>): EState {
  let next: EState = { ...state, sections: state.sections.map((section, i) => (i !== sectionIndex ? section : { ...section, questions: section.questions.map((item, j) => (j === questionIndex ? { ...item, ...patch, id: item.id } : item)) })) };
  const current = state.sections[sectionIndex]?.questions[questionIndex];
  if (!current) return state;
  if (patch.id !== undefined && patch.id !== current.id) next = renameQuestion(next, current.id, patch.id);
  // While the id is still the generated placeholder, follow the English label (unless a formula already depends on it).
  if (patch.labelEn !== undefined && placeholder.test(current.id) && !referenced(state, current.id)) {
    const suggestion = camel(patch.labelEn);
    if (suggestion) next = renameQuestion(next, current.id, uniqueId(suggestion, allIds(next).filter((id) => id !== current.id)));
  }
  // Switching to a typed question drops its formula; switching to a calculated one starts empty.
  if (patch.kind === 'input') next = { ...next, sections: next.sections.map((section, i) => (i !== sectionIndex ? section : { ...section, questions: section.questions.map((item, j) => (j === questionIndex ? { ...item, add: [], subtract: [] } : item)) })) };
  return next;
}

export function addQuestion(state: EState, sectionIndex: number): EState {
  let n = 1; while (allIds(state).includes(`question${n}`)) n += 1;
  const base = `question${n}`;
  const fresh: EQuestion = { uid: nextUid(), id: base, labelEn: '', labelZh: '', kind: 'input', unit: 'currency', perCategory: true, max: '', add: [], subtract: [] };
  return { ...state, sections: state.sections.map((section, i) => (i === sectionIndex ? { ...section, questions: [...section.questions, fresh] } : section)) };
}

export function removeQuestion(state: EState, sectionIndex: number, questionIndex: number): EState {
  const removed = state.sections[sectionIndex]?.questions[questionIndex];
  if (!removed) return state;
  const strip = (ids: string[]) => ids.filter((id) => id !== removed.id);
  return { ...state, sections: state.sections.map((section, i) => ({ ...section, questions: section.questions.filter((_, j) => !(i === sectionIndex && j === questionIndex)).map((item) => ({ ...item, add: strip(item.add), subtract: strip(item.subtract) })) })) };
}

/** Move the item at `from` so it ends up at `to`, shifting the others (what a drag and drop does). */
export function reorder<T>(items: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= items.length || to >= items.length) return items;
  const next = [...items];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved!);
  return next;
}
export const moveQuestionTo = (state: EState, sectionIndex: number, from: number, to: number): EState => ({ ...state, sections: state.sections.map((section, i) => (i === sectionIndex ? { ...section, questions: reorder(section.questions, from, to) } : section)) });
export const moveSectionTo = (state: EState, from: number, to: number): EState => ({ ...state, sections: reorder(state.sections, from, to) });
export const moveCategoryTo = (state: EState, from: number, to: number): EState => ({ ...state, categories: reorder(state.categories, from, to) });

export function addSection(state: EState): EState {
  let n = 1; while (state.sections.some((section) => section.id === `section${n}`)) n += 1;
  return { ...state, sections: [...state.sections, { uid: nextUid(), id: `section${n}`, titleEn: '', titleZh: '', hintEn: '', hintZh: '', questions: [] }] };
}
export const updateSection = (state: EState, index: number, patch: Partial<Omit<ESection, 'questions'>>): EState => {
  const current = state.sections[index];
  if (!current) return state;
  const next = { ...patch };
  if (patch.titleEn !== undefined && placeholder.test(current.id)) {
    const suggestion = camel(patch.titleEn);
    if (suggestion) next.id = uniqueId(suggestion, state.sections.filter((_, i) => i !== index).map((section) => section.id));
  }
  return { ...state, sections: state.sections.map((section, i) => (i === index ? { ...section, ...next } : section)) };
};
export const removeSection = (state: EState, index: number): EState => {
  const removed = new Set((state.sections[index]?.questions ?? []).map((item) => item.id));
  const strip = (ids: string[]) => ids.filter((id) => !removed.has(id));
  return { ...state, sections: state.sections.filter((_, i) => i !== index).map((section) => ({ ...section, questions: section.questions.map((item) => ({ ...item, add: strip(item.add), subtract: strip(item.subtract) })) })) };
};

export function addCategory(state: EState): EState {
  let n = 1; while (state.categories.some((category) => category.id === `category${n}`)) n += 1;
  return { ...state, categories: [...state.categories, { uid: nextUid(), id: `category${n}`, labelEn: '', labelZh: '' }] };
}
export const updateCategory = (state: EState, index: number, patch: Partial<ECategory>): EState => {
  const current = state.categories[index];
  if (!current) return state;
  const next = { ...patch };
  if (patch.labelEn !== undefined && placeholder.test(current.id)) {
    const suggestion = camel(patch.labelEn).toLowerCase();
    if (suggestion) next.id = uniqueId(suggestion.slice(0, 24), state.categories.filter((_, i) => i !== index).map((category) => category.id));
  }
  return { ...state, categories: state.categories.map((category, i) => (i === index ? { ...category, ...next } : category)) };
};
export const removeCategory = (state: EState, index: number): EState => ({ ...state, categories: state.categories.filter((_, i) => i !== index) });

// ---------- supporting document kinds ----------
/** `Payroll summary` -> `payroll-summary`: document ids are lowercase words joined by hyphens. */
const kebab = (label: string): string => {
  const words = label.normalize('NFKD').replace(/[^A-Za-z0-9 ]+/g, ' ').trim().toLowerCase().split(/\s+/).filter(Boolean);
  const joined = words.join('-');
  return /^[a-z]/.test(joined) ? joined.slice(0, 32).replace(/-+$/, '') : '';
};
export function addDocument(state: EState): EState {
  let n = 1; while (state.documents.some((doc) => doc.id === `document${n}`)) n += 1;
  return { ...state, documents: [...state.documents, { uid: nextUid(), id: `document${n}`, labelEn: '', labelZh: '', required: false }] };
}
export function updateDocument(state: EState, index: number, patch: Partial<EDocument>): EState {
  const current = state.documents[index];
  if (!current) return state;
  const next = { ...patch };
  // While the id is still the generated placeholder, follow the English name.
  if (patch.labelEn !== undefined && placeholder.test(current.id)) {
    const suggestion = kebab(patch.labelEn);
    if (suggestion && suggestion !== 'other') next.id = uniqueId(suggestion, state.documents.filter((_, i) => i !== index).map((doc) => doc.id));
  }
  return { ...state, documents: state.documents.map((doc, i) => (i === index ? { ...doc, ...next, uid: doc.uid } : doc)) };
}
export const removeDocument = (state: EState, index: number): EState => ({ ...state, documents: state.documents.filter((_, i) => i !== index) });
export const moveDocumentTo = (state: EState, from: number, to: number): EState => ({ ...state, documents: reorder(state.documents, from, to) });
