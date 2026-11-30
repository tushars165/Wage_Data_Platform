export type AssessmentStatus = 'above' | 'near' | 'below';

/** Scope id of the facility-wide figures inside `MethodologyInput.scopes`. Other scopes are worker category ids. */
export const FACILITY = 'facility';

export interface MethodologyInput {
  /** scope id -> measure id -> value. Must contain `facility`; worker category scopes are optional. */
  scopes: Record<string, Record<string, number>>;
  /** The living-wage benchmark to compare against, in `currency`. */
  benchmarkAmount: number;
  currency: string;
}

export interface MethodologyParams {
  /** A wage within this percentage of the benchmark counts as "near". */
  nearBandPercent: number;
  /** In-kind benefits count up to this share of the benchmark. 0 means in-kind benefits are not counted at all. */
  inKindCapPercentOfBenchmark: number;
  /**
   * The cash wage compared with the benchmark. `take-home`: net pay, after tax, social security and other deductions:
   * what the worker actually receives. `gross`: pay before deductions (versions before 2.0.0).
   */
  wageBasis: WageBasis;
  /** True: overtime pay is left out, so the wage compared is what standard working hours earn. */
  excludeOvertime: boolean;
}

export type WageBasis = 'gross' | 'take-home';

export interface ScopeResult {
  grossPay: number;
  netPay: number;
  /** The cash part of the counted wage: take-home or gross pay, less overtime pay when the version leaves it out. */
  cashWage: number;
  /** Overtime pay taken out of the cash wage (0 when overtime counts). */
  overtimeExcluded: number;
  inKindTotal: number;
  /** The most in-kind value that may be counted: benchmark × cap percentage. */
  inKindCap: number;
  inKindCounted: number;
  /** In-kind value above the cap, which is not counted. */
  inKindExcess: number;
  /** Cash wage plus the counted in-kind value: the figure compared with the benchmark. */
  countedWage: number;
  gapAmount: number;
  gapPercent: number;
  status: AssessmentStatus;
}

/** Plain chart data, so any screen can draw it and a methodology can add charts without touching the UI. */
export interface ChartSpec {
  id: string;
  /** Translation keys in the shared `common` namespace. */
  titleKey: string;
  hintKey: string;
  type: 'bar' | 'stacked';
  series: Array<{ key: string; labelKey: string }>;
  /** One row per scope; `scope` is a worker category id or `facility`. */
  data: Array<Record<string, string | number>>;
  reference?: { labelKey: string; value: number };
}

export interface MethodologyResult {
  methodologyId: string;
  version: string;
  currency: string;
  benchmarkAmount: number;
  facility: ScopeResult;
  /** Results per worker category, when the report has them. */
  categories: Record<string, ScopeResult>;
  charts: ChartSpec[];
}

export interface Methodology {
  id: string;
  version: string;
  /** True while the rules are sample rules and not the partner's verified methodology. */
  illustrative: boolean;
  /** Translation key (shared `common` namespace) for a one-line description of this version. */
  descriptionKey: string;
  /** Written by the admin who published the version. Shown instead of the translated description when present. */
  description?: string;
  params: MethodologyParams;
  assess: (input: MethodologyInput) => MethodologyResult;
}
