/**
 * Impact metrics (BF-0): usage events, KPI definitions and results. Shared by the server (which records events and
 * computes snapshots) and the screens (which show them). A "tenant" in the business-features brief is a partner here.
 */

/** Events the server records itself. */
export const SERVER_EVENTS = ['report_started', 'report_submitted', 'report_returned', 'report_approved', 'reminder_sent', 'action_plan_created', 'assessments_completed'] as const;
/** Events the browser may send (POST /api/v1/events). Everything else is refused. */
export const CLIENT_EVENTS = ['import_used', 'copy_last_used', 'report_time_spent'] as const;

export type ServerEventName = (typeof SERVER_EVENTS)[number];
export type ClientEventName = (typeof CLIENT_EVENTS)[number];
export type EventName = ServerEventName | ClientEventName;

/** Event properties: record IDs, counts and short codes only. Never names, emails or free text. */
export type EventProps = Record<string, string | number | boolean>;

export interface UsageEvent {
  id: string;
  /** The partner (tenant) the event belongs to. Absent for organization-level events. */
  partnerId?: string;
  /** Who did it, by ID only. Absent for scheduled jobs. */
  userId?: string;
  event: EventName;
  props: EventProps;
  /** ISO timestamp. */
  at: string;
}

export const KPI_KEYS = [
  'avg-report-minutes', 'on-time-pct', 'cycle-close-days', 'reviews-per-reviewer', 'tickets-per-100-reports',
  'adoption-payroll-import', 'adoption-copy-last', 'adoption-action-plans', 'suppliers-multi-buyer', 'renewal-rate',
  'reports-processed', 'workers-covered', 'hours-saved',
] as const;
export type KpiKey = (typeof KPI_KEYS)[number];

export type KpiUnit = 'minutes' | 'percent' | 'days' | 'count' | 'hours' | 'ratio';

/** A KPI value with the inputs and formula that produced it ("How was this worked out?"). */
export interface KpiResult {
  key: KpiKey;
  unit: KpiUnit;
  /** Null when the KPI cannot be calculated yet (see `unavailableReason`). */
  value: number | null;
  /** Plain-language formula. */
  formula: string;
  /** The numbers that went into the formula. */
  inputs: Record<string, number | string | null>;
  /** Why there is no value: the feature it needs is not built, or there is no data yet. */
  unavailableReason?: 'needs-feature' | 'no-data';
  /** For `needs-feature`: the business feature that will provide the data (for example `BF-1`). */
  needsFeature?: string;
  /** True when any input is sample data (seeded demo events or a sample baseline). */
  sample: boolean;
}

/** A baseline the organization records, e.g. how long a report took before the platform. Partner absent = everyone. */
export interface KpiBaseline { partnerId?: string; kpiKey: KpiKey; value: number; source: string; sample: boolean; setBy: string; setAt: string; }

/** One stored KPI value for one scope and period (written by the nightly job). */
export interface KpiSnapshot { partnerId?: string; kpiKey: KpiKey; period: string; value: number | null; trace: KpiResult; calculatedAt: string; }

/** GET /api/v1/impact response. */
export interface ImpactResponse {
  /** `all` for the whole organization, or a partner ID. */
  scope: string;
  asOf: string;
  kpis: KpiResult[];
  baselines: KpiBaseline[];
  /** Stored nightly values for this scope, oldest first. */
  history: KpiSnapshot[];
  /** Scopes the caller may choose from. */
  scopes: Array<{ id: string; name: string }>;
}
