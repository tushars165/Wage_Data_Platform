import { z } from 'zod';
import type { CollectionTypes } from '../types';

/**
 * Validation for every shared record, used by the API server on each save (and usable by forms).
 * Each schema is checked against its TypeScript type at compile time (`Matches` below), so the two cannot drift.
 * The server also checks business rules (scope, status changes, immutability) that a schema cannot express.
 */

const id = z.string().trim().min(1).max(120).regex(/^[A-Za-z0-9._:-]+$/, 'IDs use letters, digits and . _ : - only');
const text = (max = 500) => z.string().max(max);
const name = z.string().trim().min(1).max(200);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected a date like 2026-01-31');
const isoDateTime = z.string().regex(/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d{1,6})?)?(Z|[+-]\d{2}:\d{2})?)?$/, 'Expected an ISO date or date-time');
/** When a record was created; the server sets it (resources.ts). */
const createdAt = isoDateTime.optional();
const money = z.number().finite().min(-1e12).max(1e12);
const version = z.string().regex(/^\d+\.\d+\.\d+$/, 'Expected a version like 1.2.0');
const status = z.enum(['active', 'inactive']);
const localized = z.record(z.string().max(10), text(2000));
const email = z.string().trim().max(320).regex(/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/, 'Expected an email address');
const contact = { contactName: text(200).optional(), contactEmail: email.optional(), contactPhone: z.string().max(40).regex(/^[+0-9 ()./-]*$/, 'Expected a phone number').optional() };
const role = z.enum(['organization-admin', 'organization-support', 'partner-admin', 'supplier-admin', 'supplier-user']);

const measureCategory = z.object({ id, label: localized.optional() }).strict();
const measureSection = z.object({ id, title: localized.optional(), hint: localized.optional() }).strict();
const documentRequirement = z.object({ id, label: localized.optional(), required: z.boolean() }).strict();
const measureDef = z.object({
  id, section: id, kind: z.enum(['input', 'computed']), unit: z.enum(['count', 'hours', 'currency']), labelKey: text(200),
  labels: localized.optional(), perCategory: z.boolean(), max: z.number().finite().optional(),
  formula: z.object({ add: z.array(id), subtract: z.array(id).optional() }).strict().optional(),
}).strict();

export const entitySchemas = {
  organizations: z.object({ id, name, country: name }).strict(),
  partners: z.object({ id, organizationId: id, name, country: name, createdAt }).strict(),
  suppliers: z.object({ id, partnerId: id, organizationId: id, name, country: name, operatingModel: z.enum(['partner-managed', 'organization-managed']), status, ...contact, createdAt }).strict(),
  facilities: z.object({ id, supplierId: id, name, country: name, region: text(200), address: text(500), status, ...contact, createdAt }).strict(),
  users: z.object({
    id, name, email, role,
    organizationId: id.optional(), partnerId: id.optional(), supplierId: id.optional(), permittedFacilityIds: z.array(id).max(1000), active: z.boolean().optional(), createdAt,
  }).strict(),
  reportingCycles: z.object({
    id, name, year: z.number().int().min(2000).max(2100), period: text(100), startDate: isoDate, dueDate: isoDate,
    status: z.enum(['open', 'closed']), templateVersion: version.optional(), createdAt,
  }).strict().refine((cycle) => cycle.dueDate >= cycle.startDate, { message: 'The due date must not be before the start date', path: ['dueDate'] }),
  reportingAssignments: z.object({ id, facilityId: id, cycleId: id, assignedAt: isoDateTime }).strict(),
  wageReports: z.object({
    id, assignmentId: id, supplierId: id, facilityId: id, cycleId: id, status: z.enum(['draft', 'pending', 'submitted', 'returned', 'approved']),
    updatedAt: isoDateTime, submittedAt: isoDateTime.optional(),
    workerCategories: z.array(z.object({ id, reportId: id, name: text(200), headcount: z.number().int().min(0).max(10_000_000) }).strict()).max(200),
    wageComponents: z.array(z.object({ id, reportId: id, kind: text(100), amount: money, currency: z.string().regex(/^[A-Z]{3}$/) }).strict()).max(200),
    measureValues: z.record(text(120), z.record(text(120), z.number().finite())).optional(),
    catalogueVersion: version.optional(),
    reviewComment: text(2000).optional(), reviewedBy: id.optional(), reviewedAt: isoDateTime.optional(), createdAt,
  }).strict(),
  wageAssessments: z.object({
    id, reportId: id, grossWage: money, netWage: money, benchmarkId: id, gapAmount: money, gapPercent: z.number().finite(),
    status: z.enum(['above', 'near', 'below']), illustrative: z.literal(true), benchmarkMatch: z.enum(['region', 'country']).optional(),
    benchmarkAmount: money.optional(), benchmarkCurrency: z.string().regex(/^[A-Z]{3}$/).optional(), methodologyId: id.optional(), methodologyVersion: version.optional(),
    countedWage: money.optional(), inKindCounted: money.optional(), inKindCap: money.optional(),
  }).strict(),
  regionalBenchmarks: z.object({
    id, country: name, region: text(200), currency: z.string().regex(/^[A-Z]{3}$/), monthlyLivingWage: money.positive(),
    effectiveFrom: isoDate, effectiveTo: isoDate.nullable(), source: text(500), notes: text(2000).optional(),
    origin: z.enum(['sample', 'upload', 'manual']).optional(), illustrative: z.boolean(), createdAt,
  }).strict().refine((item) => item.effectiveTo === null || item.effectiveTo >= item.effectiveFrom, { message: 'The end date must not be before the start date', path: ['effectiveTo'] }),
  supportingDocuments: z.object({
    id, reportId: id, category: text(200), fileName: z.string().trim().min(1).max(255), mimeType: text(200),
    sizeBytes: z.number().int().min(0).max(10 * 1024 * 1024), addedAt: isoDateTime,
  }).strict(),
  activityLogs: z.object({ id, actorId: id, action: text(100), entityType: text(100), entityId: text(200), summary: text(1000), createdAt: isoDateTime }).strict(),
  methodologyVersions: z.object({
    id, methodologyId: id, version, status: z.enum(['draft', 'published']), nearBandPercent: z.number().min(0).max(50),
    inKindCapPercent: z.number().min(0).max(100), wageBasis: z.enum(['gross', 'take-home']).optional(), excludeOvertime: z.boolean().optional(), notes: text(4000), basedOnVersion: version.optional(), createdBy: id,
    createdAt: isoDateTime, updatedAt: isoDateTime, publishedBy: id.optional(), publishedAt: isoDateTime.optional(),
  }).strict(),
  templateVersions: z.object({
    id, version, status: z.enum(['draft', 'published']), name, notes: text(4000),
    categories: z.array(measureCategory).max(100), sections: z.array(measureSection).max(100), measures: z.array(measureDef).max(1000),
    documents: z.array(documentRequirement).max(100).optional(), basedOnVersion: version.optional(), createdBy: id,
    createdAt: isoDateTime, updatedAt: isoDateTime, publishedBy: id.optional(), publishedAt: isoDateTime.optional(),
  }).strict(),
  actionPlans: z.object({
    id, supplierId: id, facilityId: id, reportId: id.optional(), title: name, status: z.enum(['open', 'in-progress', 'done']), targetDate: isoDate,
    steps: z.array(z.object({ id, text: z.string().trim().min(1).max(500), owner: text(200), dueDate: isoDate, done: z.boolean() }).strict()).max(50),
    notes: text(4000).optional(), createdBy: id, createdAt: isoDateTime, updatedAt: isoDateTime,
  }).strict(),
} satisfies { [C in keyof CollectionTypes]: z.ZodType };

/** Compile-time check: what each schema accepts is exactly its entity type. Fails to compile if they drift. */
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
type Matches = { [C in keyof CollectionTypes]: Same<z.infer<(typeof entitySchemas)[C]>, CollectionTypes[C]> extends true ? never : C }[keyof CollectionTypes];
const schemasMatchTypes: [Matches] extends [never] ? true : Matches = true;
void schemasMatchTypes;

/** Readable problems, for example `dueDate: The due date must not be before the start date`. */
export function describeIssues(error: z.ZodError): string[] {
  return error.issues.slice(0, 10).map((issue) => `${issue.path.join('.') || '(record)'}: ${issue.message}`);
}
