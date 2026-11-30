import { sql } from 'drizzle-orm';
import { boolean, customType, doublePrecision, index, integer, jsonb, numeric, pgSchema, text, uniqueIndex } from 'drizzle-orm/pg-core';
import type { MeasureCategory, MeasureDef, MeasureSection, DocumentRequirement } from '../../../src/shared/measures/types';
import type { ActionPlanStatus, ActionPlanStep, OperatingModel, Permission, ReportStatus, UserRole, WageComponent, WorkerCategory } from '../../../src/shared/types';

/**
 * One table per API collection. Column keys are the entity field names from `src/shared/types`
 * (stored as snake_case). Primary keys are the prototype's stable string IDs (`sup-001`).
 *
 * Phase 2 notes:
 * - Dates and timestamps are ISO-8601 text, exactly as the contract sends them. The seed data mixes
 *   `2025-01-10` and `2025-01-10T09:00:00Z`; moving to `date`/`timestamptz` waits for Phase 5 writes.
 * - Nested arrays (worker categories, wage components, template measures) are jsonb.
 * - Money is numeric(14,2); percentages are double precision.
 */

/**
 * Every table lives in its own `wage` schema, so the platform can share a database (for example a Supabase project
 * used by other apps) without touching or seeing anything else in it.
 */
export const wage = pgSchema('wage');

const money = () => numeric({ precision: 14, scale: 2, mode: 'number' });
/** Optional contact person for a supplier or facility (`ContactFields`). */
const contactColumns = () => ({ contactName: text(), contactEmail: text(), contactPhone: text() });

export const organizations = wage.table('organizations', {
  id: text().primaryKey(),
  name: text().notNull(),
  country: text().notNull(),
});

export const partners = wage.table('partners', {
  id: text().primaryKey(),
  organizationId: text().notNull().references(() => organizations.id),
  name: text().notNull(),
  country: text().notNull(),
  createdAt: text(),
});

export const suppliers = wage.table('suppliers', {
  id: text().primaryKey(),
  partnerId: text().notNull().references(() => partners.id),
  organizationId: text().notNull().references(() => organizations.id),
  name: text().notNull(),
  country: text().notNull(),
  operatingModel: text().$type<OperatingModel>().notNull(),
  status: text().$type<'active' | 'inactive'>().notNull(),
  ...contactColumns(),
  createdAt: text(),
}, (t) => [index().on(t.partnerId), index().on(t.organizationId)]);

export const facilities = wage.table('facilities', {
  id: text().primaryKey(),
  supplierId: text().notNull().references(() => suppliers.id),
  name: text().notNull(),
  country: text().notNull(),
  region: text().notNull(),
  address: text().notNull(),
  status: text().$type<'active' | 'inactive'>().notNull(),
  ...contactColumns(),
  createdAt: text(),
}, (t) => [index().on(t.supplierId)]);

export const users = wage.table('users', {
  id: text().primaryKey(),
  name: text().notNull(),
  email: text().notNull(),
  role: text().$type<UserRole>().notNull(),
  organizationId: text().references(() => organizations.id),
  partnerId: text().references(() => partners.id),
  supplierId: text().references(() => suppliers.id),
  permittedFacilityIds: text().array().notNull().default([]),
  active: boolean(),
  /** scrypt hash (see passwords.ts). Never sent to clients. Null: the user has not set a password yet (pending invitation). */
  passwordHash: text(),
  createdAt: text(),
}, (t) => [uniqueIndex('users_email_lower_idx').on(sql`lower(${t.email})`)]);

export const reportingCycles = wage.table('reporting_cycles', {
  id: text().primaryKey(),
  name: text().notNull(),
  year: integer().notNull(),
  period: text().notNull(),
  startDate: text().notNull(),
  dueDate: text().notNull(),
  status: text().$type<'open' | 'closed'>().notNull(),
  templateVersion: text(),
  createdAt: text(),
});

export const reportingAssignments = wage.table('reporting_assignments', {
  id: text().primaryKey(),
  facilityId: text().notNull().references(() => facilities.id),
  cycleId: text().notNull().references(() => reportingCycles.id),
  assignedAt: text().notNull(),
}, (t) => [index().on(t.facilityId), index().on(t.cycleId)]);

export const wageReports = wage.table('wage_reports', {
  id: text().primaryKey(),
  assignmentId: text().notNull().references(() => reportingAssignments.id),
  supplierId: text().notNull().references(() => suppliers.id),
  facilityId: text().notNull().references(() => facilities.id),
  cycleId: text().notNull().references(() => reportingCycles.id),
  status: text().$type<ReportStatus>().notNull(),
  updatedAt: text().notNull(),
  submittedAt: text(),
  workerCategories: jsonb().$type<WorkerCategory[]>().notNull(),
  wageComponents: jsonb().$type<WageComponent[]>().notNull(),
  measureValues: jsonb().$type<Record<string, Record<string, number>>>(),
  catalogueVersion: text(),
  reviewComment: text(),
  reviewedBy: text(),
  reviewedAt: text(),
  createdAt: text(),
}, (t) => [index().on(t.supplierId), index().on(t.facilityId), index().on(t.cycleId)]);

export const wageAssessments = wage.table('wage_assessments', {
  id: text().primaryKey(),
  reportId: text().notNull().references(() => wageReports.id),
  grossWage: money().notNull(),
  netWage: money().notNull(),
  benchmarkId: text().notNull(),
  gapAmount: money().notNull(),
  gapPercent: doublePrecision().notNull(),
  status: text().$type<'above' | 'near' | 'below'>().notNull(),
  illustrative: boolean().$type<true>().notNull(),
  benchmarkMatch: text().$type<'region' | 'country'>(),
  benchmarkAmount: money(),
  benchmarkCurrency: text(),
  methodologyId: text(),
  methodologyVersion: text(),
  countedWage: money(),
  inKindCounted: money(),
  inKindCap: money(),
}, (t) => [index().on(t.reportId)]);

export const regionalBenchmarks = wage.table('regional_benchmarks', {
  id: text().primaryKey(),
  country: text().notNull(),
  region: text().notNull(),
  currency: text().notNull(),
  monthlyLivingWage: money().notNull(),
  effectiveFrom: text().notNull(),
  /** Null is meaningful here: no end date yet. */
  effectiveTo: text(),
  source: text().notNull(),
  notes: text(),
  origin: text().$type<'sample' | 'upload' | 'manual'>(),
  illustrative: boolean().notNull(),
  createdAt: text(),
}, (t) => [index().on(t.country, t.region)]);

export const supportingDocuments = wage.table('supporting_documents', {
  id: text().primaryKey(),
  /** No foreign key: suppliers may attach documents before the report's first save (id `report-<assignment id>`). The API checks it. */
  reportId: text().notNull(),
  category: text().notNull(),
  fileName: text().notNull(),
  mimeType: text().notNull(),
  sizeBytes: integer().notNull(),
  addedAt: text().notNull(),
}, (t) => [index().on(t.reportId)]);

export const actionPlans = wage.table('action_plans', {
  id: text().primaryKey(),
  supplierId: text().notNull().references(() => suppliers.id),
  facilityId: text().notNull().references(() => facilities.id),
  /** No foreign key: kept even if the report is replaced. */
  reportId: text(),
  title: text().notNull(),
  status: text().$type<ActionPlanStatus>().notNull(),
  targetDate: text().notNull(),
  steps: jsonb().$type<ActionPlanStep[]>().notNull(),
  notes: text(),
  createdBy: text().notNull(),
  createdAt: text().notNull(),
  updatedAt: text().notNull(),
}, (t) => [index().on(t.supplierId), index().on(t.facilityId)]);

/** PostgreSQL `bytea` as a Node Buffer. */
const bytea = customType<{ data: Buffer; driverData: Buffer | Uint8Array }>({
  dataType: () => 'bytea',
  fromDriver: (value) => Buffer.isBuffer(value) ? value : Buffer.from(value),
});

/** Supporting-document file contents, keyed `document:<id>`. */
export const documentFiles = wage.table('document_files', {
  key: text().primaryKey(),
  data: bytea().notNull(),
  sizeBytes: integer().notNull(),
  storedAt: text().notNull(),
});

export const activityLogs = wage.table('activity_logs', {
  id: text().primaryKey(),
  actorId: text().notNull(),
  action: text().notNull(),
  entityType: text().notNull(),
  entityId: text().notNull(),
  summary: text().notNull(),
  createdAt: text().notNull(),
}, (t) => [index().on(t.createdAt)]);

export const methodologyVersions = wage.table('methodology_versions', {
  id: text().primaryKey(),
  methodologyId: text().notNull(),
  version: text().notNull(),
  status: text().$type<'draft' | 'published'>().notNull(),
  nearBandPercent: doublePrecision().notNull(),
  inKindCapPercent: doublePrecision().notNull(),
  wageBasis: text().$type<'gross' | 'take-home'>(),
  excludeOvertime: boolean(),
  notes: text().notNull(),
  basedOnVersion: text(),
  createdBy: text().notNull(),
  createdAt: text().notNull(),
  updatedAt: text().notNull(),
  publishedBy: text(),
  publishedAt: text(),
});

export const templateVersions = wage.table('template_versions', {
  id: text().primaryKey(),
  version: text().notNull(),
  status: text().$type<'draft' | 'published'>().notNull(),
  name: text().notNull(),
  notes: text().notNull(),
  categories: jsonb().$type<MeasureCategory[]>().notNull(),
  sections: jsonb().$type<MeasureSection[]>().notNull(),
  measures: jsonb().$type<MeasureDef[]>().notNull(),
  documents: jsonb().$type<DocumentRequirement[]>(),
  basedOnVersion: text(),
  createdBy: text().notNull(),
  createdAt: text().notNull(),
  updatedAt: text().notNull(),
  publishedBy: text(),
  publishedAt: text(),
});

/** Sign-in sessions. The token lives only in the user's httpOnly cookie; the database keeps its SHA-256 hash. */
export const sessions = wage.table('sessions', {
  tokenHash: text().primaryKey(),
  userId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
  createdAt: text().notNull(),
  expiresAt: text().notNull(),
}, (t) => [index().on(t.userId)]);

/** One-time links for setting a password (invitation or reset). Only a SHA-256 hash of the token is stored. */
export const passwordTokens = wage.table('password_tokens', {
  tokenHash: text().primaryKey(),
  userId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
  purpose: text().$type<'reset' | 'invite'>().notNull(),
  createdAt: text().notNull(),
  expiresAt: text().notNull(),
  usedAt: text(),
}, (t) => [index().on(t.userId)]);

/** Role permissions changed from the defaults (Roles page). Roles without a row use ROLE_PERMISSIONS. */
export const rolePermissions = wage.table('role_permissions', {
  role: text().$type<UserRole>().primaryKey(),
  permissions: text().array().$type<Permission[]>().notNull(),
  updatedBy: text().notNull(),
  updatedAt: text().notNull(),
});

/**
 * Request counts for rate limits (sign-in, password links), one row per limit, client and minute. Kept in the
 * database because serverless instances share no memory.
 */
export const rateLimits = wage.table('rate_limits', {
  key: text().primaryKey(),
  count: integer().notNull(),
  expiresAt: text().notNull(),
}, (t) => [index().on(t.expiresAt)]);

/** Reminder emails already sent, so the daily job sends each one once (overdue reminders once a week). */
export const reminderLog = wage.table('reminder_log', {
  key: text().primaryKey(),
  userId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
  sentAt: text().notNull(),
}, (t) => [index().on(t.userId)]);

/**
 * Usage events for impact metrics (BF-0). Properties hold record IDs, counts and short codes only (checked by
 * `checkEventProps`), never names or emails. No foreign keys: the history stays when a record is deleted.
 */
export const events = wage.table('events', {
  id: text().primaryKey(),
  partnerId: text(),
  userId: text(),
  event: text().notNull(),
  props: jsonb().$type<Record<string, string | number | boolean>>().notNull(),
  at: text().notNull(),
}, (t) => [index().on(t.event, t.at), index().on(t.partnerId)]);

/** KPI values per scope (`all` or a partner ID) and month, written by the nightly job. `trace` holds the formula and inputs. */
export const kpiSnapshots = wage.table('kpi_snapshots', {
  scope: text().notNull(),
  kpiKey: text().notNull(),
  period: text().notNull(),
  value: doublePrecision(),
  trace: jsonb().notNull(),
  calculatedAt: text().notNull(),
}, (t) => [uniqueIndex().on(t.scope, t.kpiKey, t.period)]);

/** Values from before the platform (e.g. minutes per report), per scope, for "hours saved". */
export const kpiBaselines = wage.table('kpi_baselines', {
  scope: text().notNull(),
  kpiKey: text().notNull(),
  value: doublePrecision().notNull(),
  source: text().notNull(),
  sample: boolean().notNull(),
  setBy: text().notNull(),
  setAt: text().notNull(),
}, (t) => [uniqueIndex().on(t.scope, t.kpiKey)]);
