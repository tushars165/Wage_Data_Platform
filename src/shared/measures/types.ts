/** Text per language code (`en`, `zh-CN`). English is the fallback. */
export type LocalizedText = Record<string, string>;

/** A group of workers a measure can be reported for. Built-in categories are named by translation keys; custom ones carry their own `label`. */
export interface MeasureCategory { id: string; label?: LocalizedText; }
/** A wizard section. Each section becomes one step. Built-in sections use the translations under `measureSections.<id>`; custom ones carry `title` and `hint`. */
export interface MeasureSection { id: string; title?: LocalizedText; hint?: LocalizedText; }

/** A kind of supporting document the supplier is asked to upload with a report. Built-in kinds are named by translation keys; custom ones carry their own `label`. */
export interface DocumentRequirement { id: string; label?: LocalizedText; /** True: the report cannot be submitted until at least one document of this kind is uploaded. */ required: boolean; }

export type MeasureKind = 'input' | 'computed';
export type MeasureUnit = 'count' | 'hours' | 'currency';

/** Computed measures are `add` minus `subtract`, each listing other measure ids of the same scope. Plain data, so a catalogue can later be loaded from JSON. */
export interface MeasureFormula { add: string[]; subtract?: string[]; }

export interface MeasureDef {
  /** Stable ID. Stored with reports, so never rename one that has been used. */
  id: string;
  section: string;
  kind: MeasureKind;
  unit: MeasureUnit;
  /** Translation key in the module that renders the measure. Used when `labels` is absent (built-in questions). */
  labelKey: string;
  /** The question's own wording per language, for questions created in the app. */
  labels?: LocalizedText;
  /** True: reported once per worker category. False: reported once for the whole facility. */
  perCategory: boolean;
  /** Upper bound for validation. Defaults depend on the unit. */
  max?: number;
  formula?: MeasureFormula;
}

export interface MeasureCatalogue {
  id: string;
  /** Shown to admins, e.g. in the cycle form. */
  name?: string;
  version: string;
  /** True while the catalogue is sample content and not the partner's verified template. */
  illustrative: boolean;
  categories: MeasureCategory[];
  sections: MeasureSection[];
  measures: MeasureDef[];
  /** Kinds of supporting documents to ask for. Absent means the default kinds (none required); an empty list means only "Other". */
  documents?: DocumentRequirement[];
}

/** measure id -> scope -> value. A scope is a worker category id, or `facility` for facility-wide measures. */
export type MeasureValues = Record<string, Record<string, number>>;
