import { ROLE_PERMISSIONS } from '../../src/shared/constants';
import { COLLECTIONS, type Collection, type EntityOf } from '../../src/shared/api/contract';
import { withRecordSource } from '../../src/shared/services/records';
import { getSupplierFacilityIds } from '../../src/shared/utils/supplier-scope';
import { isAwaitingReview, isReportLocked, withoutReviewFields } from '../../src/shared/utils/report-status';
import { stableJson } from '../../src/shared/api/record-version';
import { checkReportQuality, hasBlockingIssues, qualityContextFor } from '../../src/shared/quality';
import { catalogueFor, checkMeasureEntries, checkMeasureNumbers, type MeasureIssue } from '../../src/shared/measures';
import { activityActionProblem } from '../../src/shared/utils/activity-actions';
import { canManagePartners, canManageReportingCycles } from '../../src/shared/utils/role-permissions';
import type { CollectionTypes, Permission, User, UserRole } from '../../src/shared/types';
import { accessibleUserScope, getAdminScope, readableRoleOptions, scopedActivities } from '../../src/modules/admin-portal/services/admin-data.service';
import type { Database } from './db/client';
import { rolePermissions } from './db/schema';
import { ApiError } from './errors';
import { TABLES, toEntity } from './resources';

/**
 * Who may see and change what (Phase 4). The visibility rules are the app's own: the server runs the same
 * functions the screens use (`getAdminScope`, `scopedActivities`, `accessibleUserScope`, `getSupplierFacilityIds`)
 * against a snapshot of the database, so the API and the screens cannot disagree.
 *
 * Scale note: each request loads the shared collections into memory. That is fine for this data set (hundreds of
 * records); with tens of thousands, move these rules into SQL filters.
 */

export type Snapshot = { [C in Collection]: EntityOf<C>[] };

export async function loadSnapshot(db: Database): Promise<Snapshot> {
  const entries = await Promise.all(COLLECTIONS.map(async (collection) => {
    const rows = await db.select().from(TABLES[collection]);
    return [collection, rows.map((row) => toEntity(collection, row as Record<string, unknown>))] as const;
  }));
  return Object.fromEntries(entries) as Snapshot;
}

/** Runs shared app code with `getRecords` reading from the snapshot. */
export const withSnapshot = <T>(snapshot: Snapshot, task: () => T): T =>
  withRecordSource(<K extends keyof CollectionTypes>(collection: K) => snapshot[collection] as CollectionTypes[K][], task);

/** Role permissions changed from the defaults. */
export async function permissionOverrides(db: Database): Promise<Partial<Record<UserRole, Permission[]>>> {
  const rows = await db.select().from(rolePermissions);
  return Object.fromEntries(rows.map((row) => [row.role, row.permissions]));
}

export async function permissionsFor(db: Database, role: UserRole): Promise<Permission[]> {
  return (await permissionOverrides(db))[role] ?? ROLE_PERMISSIONS[role];
}

export interface AccessContext {
  user: User;
  permissions: Permission[];
  snapshot: Snapshot;
  supplierIds: Set<string>;
  facilityIds: Set<string>;
  reportIds: Set<string>;
  isSupplier: boolean;
}

export async function accessContext(db: Database, user: User): Promise<AccessContext> {
  const [snapshot, permissions] = await Promise.all([loadSnapshot(db), permissionsFor(db, user.role)]);
  const isSupplier = user.role.startsWith('supplier');
  let supplierIds: Set<string>;
  let facilityIds: Set<string>;
  if (isSupplier) {
    facilityIds = getSupplierFacilityIds(user, snapshot.facilities);
    supplierIds = new Set(user.supplierId ? [user.supplierId] : []);
  } else {
    const scope = withSnapshot(snapshot, () => getAdminScope(user));
    supplierIds = new Set(scope.suppliers.map((item) => item.id));
    facilityIds = new Set(scope.facilities.map((item) => item.id));
  }
  const reportIds = new Set(snapshot.wageReports.filter((report) => supplierIds.has(report.supplierId) && facilityIds.has(report.facilityId)).map((report) => report.id));
  return { user, permissions, snapshot, supplierIds, facilityIds, reportIds, isSupplier };
}

const forbidden = (message: string) => new ApiError('forbidden', message, { status: 403 });
const conflict = (message: string) => new ApiError('conflict', message, { status: 409 });

/** The organization a user belongs to (suppliers' users have it through their supplier). */
function organizationOf(ctx: AccessContext): string | undefined {
  if (ctx.user.organizationId) return ctx.user.organizationId;
  return ctx.snapshot.suppliers.find((supplier) => supplier.id === ctx.user.supplierId)?.organizationId;
}

/** The report a supporting document belongs to may not be saved yet: its id is then `report-<assignment id>`. */
function reportInScope(ctx: AccessContext, reportId: string): boolean {
  if (ctx.reportIds.has(reportId)) return true;
  if (ctx.snapshot.wageReports.some((report) => report.id === reportId)) return false;
  const assignment = ctx.snapshot.reportingAssignments.find((item) => `report-${item.id}` === reportId);
  return !!assignment && ctx.facilityIds.has(assignment.facilityId);
}

/** Read filter for one collection. */
export function visibleRecords<C extends Collection>(ctx: AccessContext, collection: C): EntityOf<C>[] {
  const s = ctx.snapshot;
  const org = organizationOf(ctx);
  const rows = s[collection] as EntityOf<C>[];
  const pick = (keep: (row: never) => boolean) => rows.filter((row) => keep(row as never));
  switch (collection) {
    case 'organizations': return pick((row: CollectionTypes['organizations']) => !org || row.id === org);
    // Partner staff see their own partner only; organization staff and suppliers see the organization's partners.
    case 'partners': return pick((row: CollectionTypes['partners']) => (!org || row.organizationId === org) && (!ctx.user.partnerId || row.id === ctx.user.partnerId));
    case 'suppliers': return pick((row: CollectionTypes['suppliers']) => ctx.supplierIds.has(row.id));
    case 'facilities': return pick((row: CollectionTypes['facilities']) => ctx.facilityIds.has(row.id));
    case 'reportingAssignments': return pick((row: CollectionTypes['reportingAssignments']) => ctx.facilityIds.has(row.facilityId));
    case 'wageReports': return pick((row: CollectionTypes['wageReports']) => ctx.reportIds.has(row.id));
    case 'wageAssessments': return pick((row: CollectionTypes['wageAssessments']) => ctx.reportIds.has(row.reportId));
    case 'actionPlans': return pick((row: CollectionTypes['actionPlans']) => ctx.supplierIds.has(row.supplierId) && ctx.facilityIds.has(row.facilityId));
    case 'supportingDocuments': return pick((row: CollectionTypes['supportingDocuments']) => reportInScope(ctx, row.reportId));
    case 'users': return pick((row: CollectionTypes['users']) => row.id === ctx.user.id
      || (ctx.isSupplier ? row.supplierId === ctx.user.supplierId
        : withSnapshot(s, () => accessibleUserScope(ctx.user, row)) || (!!row.supplierId && ctx.supplierIds.has(row.supplierId)) || (!!org && row.organizationId === org)));
    case 'activityLogs': {
      if (ctx.isSupplier) {
        const allowed = new Set([...ctx.supplierIds, ...ctx.facilityIds, ...ctx.reportIds]);
        return pick((row: CollectionTypes['activityLogs']) => row.actorId === ctx.user.id || allowed.has(row.entityId));
      }
      const ids = new Set(withSnapshot(s, () => scopedActivities(ctx.user)).map((item) => item.id));
      return pick((row: CollectionTypes['activityLogs']) => ids.has(row.id));
    }
    // Reference data every signed-in user needs: cycles, benchmarks, methodology and template versions.
    default: return rows;
  }
}

const need = (ctx: AccessContext, permission: Permission) => {
  if (!ctx.permissions.includes(permission)) throw forbidden(`Your role does not have the "${permission}" permission.`);
};

/**
 * Write rules for PUT (`after` set) and DELETE (`after` undefined). `before` is the stored record, if any.
 * Throws ApiError `forbidden` (not allowed) or `conflict` (allowed in general, but not in this state).
 */
export function checkWrite<C extends Collection>(ctx: AccessContext, collection: C, before: EntityOf<C> | undefined, after: EntityOf<C> | undefined): void {
  const { user } = ctx;
  const org = organizationOf(ctx);
  const records = [before, after].filter(Boolean) as EntityOf<C>[];
  const each = <T,>(test: (record: T) => boolean, message: string) => { if (!records.every((record) => test(record as unknown as T))) throw forbidden(message); };

  switch (collection) {
    case 'organizations':
    case 'partners':
      if (!canManagePartners(user)) throw forbidden('Only an organization admin can change organizations and partners.');
      each<{ id: string; organizationId?: string }>((row) => (row.organizationId ?? row.id) === org, 'That record belongs to another organization.');
      return;
    case 'suppliers':
      need(ctx, 'manage-suppliers');
      each<CollectionTypes['suppliers']>((row) => (!org || row.organizationId === org) && (!user.partnerId || row.partnerId === user.partnerId), 'That supplier is outside your organization or partner.');
      if (before) each<CollectionTypes['suppliers']>((row) => row.id !== before.id || ctx.supplierIds.has(row.id), 'That supplier is outside your scope.');
      return;
    case 'facilities':
      need(ctx, 'manage-facilities');
      each<CollectionTypes['facilities']>((row) => ctx.supplierIds.has(row.supplierId), 'That facility belongs to a supplier outside your scope.');
      return;
    case 'users': {
      need(ctx, 'manage-users');
      const allowedRoles = withSnapshot(ctx.snapshot, () => readableRoleOptions(user));
      if (after && !allowedRoles.includes((after as CollectionTypes['users']).role)) throw forbidden(`You cannot give the role "${(after as CollectionTypes['users']).role}".`);
      each<CollectionTypes['users']>((row) => withSnapshot(ctx.snapshot, () => accessibleUserScope(user, row)) || (!!row.supplierId && ctx.supplierIds.has(row.supplierId)) || (!!org && row.organizationId === org && user.role === 'organization-admin'), 'That user is outside your scope.');
      if (!after && before && (before as CollectionTypes['users']).id === user.id) throw conflict('You cannot delete your own account.');
      return;
    }
    case 'reportingCycles':
      need(ctx, 'assign-cycles');
      if (!canManageReportingCycles(user, ctx.permissions)) throw forbidden('Reporting cycles are shared by every partner, so only organization staff can create or change them.');
      return;
    case 'reportingAssignments':
      need(ctx, 'assign-cycles');
      each<CollectionTypes['reportingAssignments']>((row) => ctx.facilityIds.has(row.facilityId), 'That facility is outside your scope.');
      return;
    case 'wageReports': {
      const old = before as CollectionTypes['wageReports'] | undefined;
      const next = after as CollectionTypes['wageReports'] | undefined;
      if (!next) throw forbidden('Wage reports cannot be deleted.');
      if (!ctx.isSupplier) {
        // Review: approve or return a submitted report. Nothing the supplier entered may change.
        need(ctx, 'review-reports');
        if (!old || !ctx.reportIds.has(old.id)) throw forbidden('That report is outside your scope.');
        if (!isAwaitingReview(old.status)) throw conflict('Only a report waiting for review can be reviewed.');
        if (next.status !== 'approved' && next.status !== 'returned') throw forbidden(`A reviewer cannot set the status "${next.status}".`);
        if (next.status === 'returned' && !next.reviewComment?.trim()) throw new ApiError('validation', 'Say what the supplier needs to correct when returning a report.', { status: 400 });
        if (stableJson(withoutReviewFields(old)) !== stableJson(withoutReviewFields(next))) throw forbidden('A review can only change the status and the review comment.');
        return;
      }
      each<CollectionTypes['wageReports']>((row) => row.supplierId === user.supplierId && ctx.facilityIds.has(row.facilityId), 'That report is for a facility outside your scope.');
      const assignment = ctx.snapshot.reportingAssignments.find((item) => item.id === next.assignmentId);
      if (!assignment || assignment.facilityId !== next.facilityId || assignment.cycleId !== next.cycleId) throw new ApiError('validation', 'The report does not match its reporting assignment.', { status: 400 });
      if (old && (old.assignmentId !== next.assignmentId || old.facilityId !== next.facilityId)) throw new ApiError('validation', 'A report cannot move to another assignment.', { status: 400 });
      if (isReportLocked(old?.status)) throw conflict(old?.status === 'approved' ? 'This report has been approved and can no longer be changed.' : 'This report has already been submitted and can no longer be changed.');
      // A returned report keeps that status while the supplier corrects it, until it is submitted again.
      const keepsReturned = next.status === 'returned' && old?.status === 'returned';
      if (next.status !== 'draft' && next.status !== 'submitted' && !keepsReturned) throw forbidden(`A supplier cannot set the status "${next.status}".`);
      // The wizard's own rules for the answers (shared/measures/rules.ts): single numbers on every save, the report
      // as a whole when it is submitted. Reports from before the detailed template have no answers to check.
      if (next.measureValues) {
        const cycle = ctx.snapshot.reportingCycles.find((item) => item.id === next.cycleId);
        const catalogue = withSnapshot(ctx.snapshot, () => catalogueFor({ report: next, cycle }));
        const found = next.status === 'submitted' ? checkMeasureEntries(next.measureValues, catalogue) : checkMeasureNumbers(next.measureValues, catalogue);
        if (found.length > 0) throw new ApiError('validation', `The report's answers need fixing: ${describeRuleIssues(found)}.`, { status: 400, details: { rules: found } });
      }
      // The same blocking data quality checks the wizard shows; a submission that skips the screen meets them here.
      if (next.status === 'submitted') {
        const issues = withSnapshot(ctx.snapshot, () => checkReportQuality(next, qualityContextFor(next)));
        if (hasBlockingIssues(issues)) {
          const codes = issues.filter((issue) => issue.severity === 'error').map((issue) => issue.code);
          throw new ApiError('validation', `The report cannot be submitted until these are fixed: ${codes.join(', ')}.`, { status: 400, details: { quality: codes } });
        }
      }
      // The last review stays as the reviewer wrote it.
      if ((old?.reviewComment ?? null) !== (next.reviewComment ?? null) || (old?.reviewedBy ?? null) !== (next.reviewedBy ?? null) || (old?.reviewedAt ?? null) !== (next.reviewedAt ?? null)) throw forbidden('Only a reviewer can change the review comment.');
      return;
    }
    case 'wageAssessments': {
      if (!ctx.isSupplier) throw forbidden('Assessments are calculated when the supplier submits a report.');
      if (!after) throw forbidden('Assessments cannot be deleted.');
      const report = ctx.snapshot.wageReports.find((item) => item.id === (after as CollectionTypes['wageAssessments']).reportId);
      if (!report || !ctx.reportIds.has(report.id)) throw forbidden('That report is outside your scope.');
      if (report.status !== 'submitted') throw conflict('A report is assessed when it is submitted.');
      return;
    }
    case 'regionalBenchmarks':
      need(ctx, 'manage-benchmarks');
      return;
    case 'supportingDocuments': {
      if (!ctx.isSupplier) throw forbidden('Only the supplier can add or remove supporting documents.');
      each<CollectionTypes['supportingDocuments']>((row) => reportInScope(ctx, row.reportId), 'That report is outside your scope.');
      const reportId = (after ?? before) as CollectionTypes['supportingDocuments'];
      if (isReportLocked(ctx.snapshot.wageReports.find((item) => item.id === reportId.reportId)?.status)) throw conflict('The report has been submitted; its documents can no longer change.');
      return;
    }
    case 'actionPlans': {
      // Suppliers plan for their own facilities; organization and partner staff who support suppliers can too.
      if (!ctx.isSupplier) need(ctx, 'support-suppliers');
      each<CollectionTypes['actionPlans']>((row) => ctx.supplierIds.has(row.supplierId) && ctx.facilityIds.has(row.facilityId)
        && ctx.snapshot.facilities.some((facility) => facility.id === row.facilityId && facility.supplierId === row.supplierId), 'That facility is outside your scope.');
      return;
    }
    case 'activityLogs': {
      // Append-only: people add their own entries; nobody edits or deletes them.
      if (!after) throw forbidden('Activity log entries cannot be deleted.');
      if ((after as CollectionTypes['activityLogs']).actorId !== user.id) throw forbidden('Activity log entries can only be recorded for yourself.');
      const actionProblem = activityActionProblem(user, (after as CollectionTypes['activityLogs']).action);
      if (actionProblem) throw forbidden(actionProblem);
      if (before && (before as CollectionTypes['activityLogs']).actorId !== user.id) throw conflict('That activity log entry already exists.');
      return;
    }
    case 'methodologyVersions':
    case 'templateVersions': {
      need(ctx, collection === 'methodologyVersions' ? 'manage-methodologies' : 'manage-templates');
      const old = before as { status?: string } | undefined;
      if (old?.status === 'published') throw conflict('A published version never changes, so results made with it stay reproducible. Create a new version instead.');
      return;
    }
    default:
      throw forbidden('This record cannot be changed.');
  }
}

/** A short English list of rule problems, e.g. "pay-missing (baseWage, temporary)". */
function describeRuleIssues(issues: MeasureIssue[]): string {
  const shown = issues.slice(0, 5).map((issue) => `${issue.code} (${issue.measureId}, ${issue.scope})`);
  return issues.length > 5 ? `${shown.join('; ')} and ${issues.length - 5} more` : shown.join('; ');
}
