import { eq, getTableColumns } from 'drizzle-orm';
import { COLLECTIONS, type Collection, type EntityOf, type ListResponse, type RecordsSnapshot } from '../../../src/shared/api/contract';
import { recordVersion } from '../../../src/shared/api/record-version';
import { describeIssues, entitySchemas } from '../../../src/shared/schemas/entities';
import { COLLECTIONS_WITH_CREATED_AT } from '../../../src/shared/utils/record-order';
import type { CollectionTypes } from '../../../src/shared/types';
import { accessContext, checkWrite, permissionOverrides, visibleRecords, type AccessContext } from '../access';
import { computeServerAssessment, pendingAssessments } from '../assessments';
import type { Database } from '../db/client';
import { track } from '../events';
import { ApiError } from '../errors';
import type { ApiRequest, Route } from '../http';
import type { Mailer } from '../mailer';
import { sendPasswordLink } from '../password-links';
import { COLLECTION_BY_PATH, HIDDEN_FIELDS, TABLES, toEntity } from '../resources';
import { requireUser } from '../sessions';
import type { FileStorage } from '../storage';

type AnyRecord = Record<string, unknown> & { id: string };
/** How far a new record's creation time may be from the server's clock (browser clocks drift). */
const CREATED_AT_TOLERANCE_MS = 10 * 60 * 1000;

/**
 * Every collection: list, read, create-or-replace (PUT) and delete, all limited to what the signed-in user may see
 * and change (access.ts). Each save is validated against the shared schema, checked against the version the caller
 * loaded (`If-Match`), and run through the workflow rules below.
 */
export function resourceRoutes(db: Database, mailer: Mailer, files: FileStorage): Route[] {
  const collectionFor = (resource: string) => {
    const collection = COLLECTION_BY_PATH.get(resource);
    if (!collection) throw new ApiError('not-found', `There is no "${resource}" resource.`, { status: 404 });
    return collection;
  };
  const context = async (request: ApiRequest) => accessContext(db, await requireUser(db, request));
  const findIn = (ctx: AccessContext, collection: Collection, id: string) =>
    (ctx.snapshot[collection] as unknown as AnyRecord[]).find((record) => record.id === id) as EntityOf<Collection> | undefined;

  /** `If-Match: "<version>"`: refuse the write when the stored record is no longer the version the caller loaded. */
  async function checkVersion(request: ApiRequest, before: unknown): Promise<void> {
    const header = request.header('if-match');
    if (!header || header === '*') return;
    const expected = String(header).replace(/^W\//, '').replace(/"/g, '');
    if (!before || await recordVersion(before) !== expected) {
      throw new ApiError('conflict', 'This record was changed by someone else since you opened it.', { status: 409 });
    }
  }

  async function store<C extends Collection>(collection: C, record: AnyRecord): Promise<EntityOf<C>> {
    const table = TABLES[collection];
    const hidden = HIDDEN_FIELDS[collection];
    const columns = getTableColumns(table) as Record<string, { hasDefault: boolean; default?: unknown }>;
    const values: Record<string, unknown> = {};
    for (const [key, column] of Object.entries(columns)) {
      if (hidden?.has(key)) continue;
      const value = record[key];
      values[key] = value === undefined ? (column.hasDefault ? column.default : null) : value;
    }
    const { id: _id, ...changes } = values;
    void _id;
    // The table union is too wide for TypeScript to relate `values` to one table's insert type; schema and database check it.
    const [row] = await db.insert(table).values(values as never).onConflictDoUpdate({ target: table.id, set: changes as never }).returning();
    return toEntity(collection, row as Record<string, unknown>);
  }

  /** Usage events for impact metrics (BF-0): a report started, submitted, returned or approved; an action plan created. */
  async function trackWorkflow(ctx: AccessContext, collection: Collection, before: AnyRecord | undefined, stored: AnyRecord): Promise<void> {
    const partnerOf = (supplierId: unknown) => ctx.snapshot.suppliers.find((item) => item.id === supplierId)?.partnerId;
    const base = { userId: ctx.user.id, partnerId: partnerOf(stored.supplierId) };
    if (collection === 'wageReports') {
      const report = stored as unknown as CollectionTypes['wageReports'];
      const ids = { reportId: report.id, cycleId: report.cycleId };
      if (!before) await track(db, 'report_started', { ...base, props: { ...ids, facilityId: report.facilityId } });
      if (report.status === before?.status) return;
      if (report.status === 'submitted') {
        const cycle = ctx.snapshot.reportingCycles.find((item) => item.id === report.cycleId);
        const onTime = Boolean(cycle && report.submittedAt && report.submittedAt.slice(0, 10) <= cycle.dueDate);
        await track(db, 'report_submitted', { ...base, props: { ...ids, facilityId: report.facilityId, onTime, resubmission: before?.status === 'returned' } });
      }
      if (report.status === 'returned') await track(db, 'report_returned', { ...base, props: ids });
      if (report.status === 'approved') await track(db, 'report_approved', { ...base, props: ids });
    }
    if (collection === 'actionPlans' && !before) await track(db, 'action_plan_created', { ...base, props: { planId: stored.id, facilityId: stored.facilityId } });
  }

  const sorted = (rows: unknown[]) => [...(rows as AnyRecord[])].sort((a, b) => a.id.localeCompare(b.id));

  return [
    // Everything the app needs after sign-in, in one request (one snapshot instead of fifteen).
    { method: 'GET', path: '/records', async handler(request): Promise<RecordsSnapshot> {
      const ctx = await context(request);
      const records = Object.fromEntries(COLLECTIONS.map((collection) => [collection, sorted(visibleRecords(ctx, collection))])) as unknown as RecordsSnapshot['records'];
      return { records, rolePermissions: await permissionOverrides(db) };
    } },

    { method: 'GET', path: '/:resource', async handler(request): Promise<ListResponse<unknown>> {
      const collection = collectionFor(request.params.resource);
      const ctx = await context(request);
      const items = [...visibleRecords(ctx, collection)] as unknown as AnyRecord[];
      return { items: items.sort((a, b) => a.id.localeCompare(b.id)) };
    } },

    { method: 'GET', path: '/:resource/:id', async handler(request) {
      const collection = collectionFor(request.params.resource);
      const ctx = await context(request);
      const record = (visibleRecords(ctx, collection) as unknown as AnyRecord[]).find((item) => item.id === request.params.id);
      if (!record) throw new ApiError('not-found', `${request.params.resource}/${request.params.id} was not found.`, { status: 404 });
      return record;
    } },

    { method: 'PUT', path: '/:resource/:id', async handler(request) {
      const collection = collectionFor(request.params.resource);
      const parsed = entitySchemas[collection].safeParse(await request.json());
      if (!parsed.success) throw new ApiError('validation', `The record is not valid: ${describeIssues(parsed.error).join('; ')}`, { status: 400, details: { issues: describeIssues(parsed.error) } });
      let record = parsed.data as AnyRecord;
      if (record.id !== request.params.id) throw new ApiError('validation', 'The id in the body must match the id in the URL.', { status: 400 });

      const ctx = await context(request);
      const before = findIn(ctx, collection, record.id) as AnyRecord | undefined;
      await checkVersion(request, before);
      // Creation time: an update keeps the stored one; a new record keeps the browser's if it is about now, else gets now.
      if (COLLECTIONS_WITH_CREATED_AT.has(collection)) {
        const { createdAt: sent, ...rest } = record;
        const sentTime = typeof sent === 'string' ? Date.parse(sent) : Number.NaN;
        const createdAt = before ? before.createdAt as string | undefined : Math.abs(sentTime - Date.now()) <= CREATED_AT_TOLERANCE_MS ? sent as string : new Date().toISOString();
        record = { ...rest, ...(createdAt ? { createdAt } : {}) } as AnyRecord;
      }
      checkWrite(ctx, collection, before as never, record as never);

      // Workflow rules applied by the server, whatever the browser sent.
      const now = new Date().toISOString();
      if (collection === 'activityLogs' && !before) record = { ...record, createdAt: now };
      if (collection === 'wageReports' && ctx.isSupplier) {
        // The server decides when a report was submitted. A first submission is stamped now; a corrected report
        // keeps the date it was first handed in. Whatever the browser sent is ignored, so dates cannot be backdated.
        const firstSubmittedAt = before?.status === 'returned' ? before.submittedAt as string | undefined : undefined;
        const { submittedAt: _ignored, ...rest } = record;
        record = record.status === 'submitted' ? { ...rest, submittedAt: firstSubmittedAt ?? now, updatedAt: now } : { ...rest, ...(before?.submittedAt ? { submittedAt: before.submittedAt } : {}) };
      }
      if (collection === 'wageReports' && !ctx.isSupplier) record = { ...record, reviewedBy: ctx.user.id, reviewedAt: now, updatedAt: now };
      if (collection === 'actionPlans') record = { ...record, createdBy: (before?.createdBy as string | undefined) ?? ctx.user.id, createdAt: (before?.createdAt as string | undefined) ?? now, updatedAt: now };
      if (collection === 'wageAssessments') {
        const report = ctx.snapshot.wageReports.find((item) => item.id === record.reportId)!;
        const computed = computeServerAssessment(ctx.snapshot, report);
        if (!computed) throw new ApiError('conflict', 'No living-wage benchmark applies to this report, so it cannot be assessed yet.', { status: 409 });
        if (computed.id !== record.id) throw new ApiError('validation', `The assessment for this report is ${computed.id}.`, { status: 400 });
        record = computed as unknown as AnyRecord;
      }

      const stored = await store(collection, record);
      await trackWorkflow(ctx, collection, before, stored as unknown as AnyRecord);

      // Audit entries for the report workflow come from the server, so they match what happened.
      const workflowReport = collection === 'wageReports' ? stored as unknown as CollectionTypes['wageReports'] : undefined;
      if (workflowReport && workflowReport.status !== before?.status && ['submitted', 'approved', 'returned'].includes(workflowReport.status)) {
        const report = workflowReport;
        const facility = ctx.snapshot.facilities.find((item) => item.id === report.facilityId)?.name ?? report.facilityId;
        const verb = report.status === 'submitted' ? 'Submitted the wage report' : report.status === 'approved' ? 'Approved the wage report' : 'Returned the wage report';
        const comment = report.status !== 'submitted' && report.reviewComment?.trim() ? `: ${report.reviewComment.trim()}` : '';
        await store('activityLogs', { id: `activity-${report.id}-${report.status}-${Date.now().toString(36)}`, actorId: ctx.user.id, action: `report-${report.status}`, entityType: 'report', entityId: report.id,
          summary: `${verb} for ${facility}${comment}`.slice(0, 1000), createdAt: now });
      }

      if (collection === 'wageReports' && record.status === 'submitted' && before?.status !== 'submitted') {
        const report = stored as unknown as CollectionTypes['wageReports'];
        const assessment = computeServerAssessment({ ...ctx.snapshot, wageReports: [...ctx.snapshot.wageReports.filter((item) => item.id !== report.id), report] }, report);
        if (assessment) await store('wageAssessments', assessment as unknown as AnyRecord);
      }
      if (collection === 'regionalBenchmarks') {
        // A new or corrected benchmark: assess the submitted reports that were waiting for one.
        const benchmarks = [...ctx.snapshot.regionalBenchmarks.filter((item) => item.id !== stored.id), stored as unknown as CollectionTypes['regionalBenchmarks']];
        const filled = pendingAssessments({ ...ctx.snapshot, regionalBenchmarks: benchmarks });
        for (const assessment of filled) await store('wageAssessments', assessment as unknown as AnyRecord);
        if (filled.length > 0) {
          await track(db, 'assessments_completed', { userId: ctx.user.id, props: { benchmarkId: stored.id, count: filled.length } });
          await store('activityLogs', { id: `activity-${Date.now()}-auto-assess`, actorId: ctx.user.id, action: 'assessments-completed', entityType: 'benchmark', entityId: stored.id as string,
            summary: `${filled.length} waiting report(s) assessed with the new benchmark`, createdAt: now });
        }
      }
      if (collection === 'users' && !before) {
        try { await sendPasswordLink(db, mailer, stored as unknown as CollectionTypes['users'], 'invite'); } catch (error) { console.error('Invitation email failed', error); }
      }
      return stored;
    } },

    { method: 'DELETE', path: '/:resource/:id', async handler(request) {
      const collection = collectionFor(request.params.resource);
      const ctx = await context(request);
      const before = findIn(ctx, collection, request.params.id);
      const visible = (visibleRecords(ctx, collection) as unknown as AnyRecord[]).some((item) => item.id === request.params.id);
      if (!before || !visible) throw new ApiError('not-found', `${request.params.resource}/${request.params.id} was not found.`, { status: 404 });
      await checkVersion(request, before);
      checkWrite(ctx, collection, before, undefined);
      const table = TABLES[collection];
      await db.delete(table).where(eq(table.id, request.params.id));
      if (collection === 'supportingDocuments') await files.delete(`document:${request.params.id}`);
    } },
  ];
}
