import type { ActivityLog, ContactFields, Facility, OperatingModel, Partner, Permission, ReportingAssignment, ReportingCycle, Supplier, User, UserRole, WageReport } from '../../../shared/types';
import { getRecords, removeRecord, saveRecords, upsertRecord } from '../../../shared/services/records';
import { getRolePermissions } from '../../../shared/utils/role-permissions';
import { isAwaitingReview, isReportComplete } from '../../../shared/utils/report-status';

export interface AdminScope { suppliers: Supplier[]; facilities: Facility[]; cycles: ReportingCycle[]; assignments: ReportingAssignment[]; }
export interface ContactDetails { contactName: string; email: string; phone: string; }
export interface SupplierFilters { partnerId?: string; country?: string; operatingModel?: OperatingModel | 'all'; }

function inOrganization<T extends { organizationId?: string }>(items: T[], user: User): T[] {
  return user.organizationId ? items.filter((item) => item.organizationId === user.organizationId) : items;
}

export function canManage(user: User | null, permission: Permission): boolean {
  return !!user && getRolePermissions(user.role).includes(permission);
}

export function getAdminScope(user: User | null): AdminScope {
  const empty: AdminScope = { suppliers: [], facilities: [], cycles: [], assignments: [] };
  if (!user || user.role.startsWith('supplier')) return empty;
  let suppliers = inOrganization(getRecords('suppliers'), user);
  if (user.partnerId) suppliers = suppliers.filter((supplier) => supplier.partnerId === user.partnerId);
  const supplierIds = new Set(suppliers.map((supplier) => supplier.id));
  let facilities = getRecords('facilities').filter((facility) => supplierIds.has(facility.supplierId));
  if (user.role === 'organization-support') facilities = facilities.filter((facility) => user.permittedFacilityIds.includes(facility.id));
  const facilityIds = new Set(facilities.map((facility) => facility.id));
  const visibleSupplierIds = new Set(facilities.map((facility) => facility.supplierId));
  suppliers = suppliers.filter((supplier) => visibleSupplierIds.has(supplier.id) || user.role === 'organization-admin' || user.role === 'partner-admin');
  const cycles = getRecords('reportingCycles');
  const assignments = getRecords('reportingAssignments').filter((assignment) => facilityIds.has(assignment.facilityId));
  return { suppliers, facilities, cycles, assignments };
}

export function filterSuppliers(user: User | null, filters: SupplierFilters = {}): Supplier[] {
  return getAdminScope(user).suppliers.filter((supplier) =>
    (!filters.partnerId || supplier.partnerId === filters.partnerId) &&
    (!filters.country || supplier.country === filters.country) &&
    (!filters.operatingModel || filters.operatingModel === 'all' || supplier.operatingModel === filters.operatingModel),
  );
}

export function nextId(prefix: string, ids: string[]): string {
  const max = ids.reduce((highest, id) => {
    const match = id.match(/(\d+)$/);
    return match ? Math.max(highest, Number(match[1])) : highest;
  }, 0);
  return `${prefix}-${String(max + 1).padStart(3, '0')}`;
}

/** The contact on a supplier or facility record, for the edit form (empty strings when not set). */
export function getContactDetails(collection: 'suppliers' | 'facilities', id: string): ContactDetails {
  const record: ContactFields | undefined = getRecords(collection).find((item) => item.id === id);
  return { contactName: record?.contactName ?? '', email: record?.contactEmail ?? '', phone: record?.contactPhone ?? '' };
}

/** `record` with the form's contact applied. Empty values are left out, so the API stores them as not set. */
function withContact<T extends ContactFields>(record: T, contact: ContactDetails): T {
  const { contactName: _name, contactEmail: _email, contactPhone: _phone, ...rest } = record;
  const name = contact.contactName.trim();
  const email = contact.email.trim();
  const phone = contact.phone.trim();
  return { ...rest, ...(name ? { contactName: name } : {}), ...(email ? { contactEmail: email } : {}), ...(phone ? { contactPhone: phone } : {}) } as T;
}

export function logAdminActivity(actor: User, action: string, entityType: string, entityId: string, summary: string): void {
  const entry: ActivityLog = { id: `activity-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, actorId: actor.id, action, entityType, entityId, summary, createdAt: new Date().toISOString() };
  upsertRecord('activityLogs', entry);
}

export function createSupplier(actor: User, values: Omit<Supplier, 'id'>, contact: ContactDetails): Supplier | undefined {
  const rows = getRecords('suppliers');
  const supplier: Supplier = withContact({ ...values, id: nextId('sup', rows.map((item) => item.id)) }, contact);
  if (!upsertRecord('suppliers', supplier)) return undefined;
  logAdminActivity(actor, 'supplier-created', 'supplier', supplier.id, `Created supplier ${supplier.name}`);
  return supplier;
}

export function updateSupplier(actor: User, supplier: Supplier, contact: ContactDetails): boolean {
  if (!upsertRecord('suppliers', withContact(supplier, contact))) return false;
  logAdminActivity(actor, 'supplier-updated', 'supplier', supplier.id, `Updated supplier ${supplier.name}`);
  return true;
}

export function createFacility(actor: User, values: Omit<Facility, 'id'>, contact: ContactDetails): Facility | undefined {
  const rows = getRecords('facilities');
  const facility: Facility = withContact({ ...values, id: nextId('fac', rows.map((item) => item.id)) }, contact);
  if (!upsertRecord('facilities', facility)) return undefined;
  logAdminActivity(actor, 'facility-created', 'facility', facility.id, `Created facility ${facility.name}`);
  return facility;
}

export function updateFacility(actor: User, facility: Facility, contact: ContactDetails): boolean {
  if (!upsertRecord('facilities', withContact(facility, contact))) return false;
  logAdminActivity(actor, 'facility-updated', 'facility', facility.id, `Updated facility ${facility.name}`);
  return true;
}

export function createReportingCycle(actor: User, values: Omit<ReportingCycle, 'id'>): ReportingCycle | undefined {
  const cycles = getRecords('reportingCycles');
  const id = nextId(`cycle-${values.year}`, cycles.filter((cycle) => cycle.year === values.year).map((cycle) => cycle.id));
  const cycle: ReportingCycle = { ...values, id };
  if (!upsertRecord('reportingCycles', cycle)) return undefined;
  logAdminActivity(actor, 'cycle-created', 'cycle', cycle.id, `Created reporting cycle ${cycle.name}`);
  return cycle;
}

export function assignFacilities(actor: User, cycleId: string, facilityIds: string[]): { added: number; duplicates: number } {
  const current = getRecords('reportingAssignments');
  const existing = new Set(current.filter((item) => item.cycleId === cycleId).map((item) => item.facilityId));
  let duplicates = 0;
  const additions: ReportingAssignment[] = [];
  for (const facilityId of facilityIds) {
    if (existing.has(facilityId)) { duplicates += 1; continue; }
    existing.add(facilityId);
    additions.push({ id: nextId('assign', [...current, ...additions].map((item) => item.id)), facilityId, cycleId, assignedAt: new Date().toISOString().slice(0, 10) });
  }
  const saved = additions.length ? saveRecords('reportingAssignments', [...current, ...additions]) : true;
  if (saved && additions.length) logAdminActivity(actor, 'facilities-assigned', 'cycle', cycleId, `Assigned ${additions.length} facility/facilities to reporting cycle`);
  return { added: saved ? additions.length : 0, duplicates };
}

export function createUser(actor: User, values: Omit<User, 'id'>): User | undefined {
  const users = getRecords('users');
  const user: User = { ...values, id: nextId('user-demo', users.map((item) => item.id)), active: values.active ?? true };
  if (!upsertRecord('users', user)) return undefined;
  logAdminActivity(actor, 'user-created', 'user', user.id, `Created demo user ${user.name} with role ${user.role}`);
  return user;
}

export function updateUser(actor: User, user: User): boolean {
  if (!upsertRecord('users', user)) return false;
  logAdminActivity(actor, 'user-updated', 'user', user.id, `Updated demo user ${user.name} and role/facility scope`);
  return true;
}

export function scopedActivities(user: User | null): ActivityLog[] {
  const scope = getAdminScope(user);
  const allowedIds = new Set([...scope.suppliers.map((item) => item.id), ...scope.facilities.map((item) => item.id), ...scope.assignments.map((item) => item.id), ...scope.assignments.map((item) => item.cycleId)]);
  const reportIds = new Set(getRecords('wageReports').filter((report) => scope.suppliers.some((supplier) => supplier.id === report.supplierId) && scope.facilities.some((facility) => facility.id === report.facilityId)).map((report) => report.id));
  if (user?.role === 'organization-admin') return getRecords('activityLogs').sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return getRecords('activityLogs').filter((activity) => allowedIds.has(activity.entityId) || reportIds.has(activity.entityId) || activity.actorId === user?.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function readableRoleOptions(actor: User): UserRole[] {
  return actor.role === 'organization-admin'
    ? ['organization-admin', 'organization-support', 'partner-admin', 'supplier-admin', 'supplier-user']
    : ['partner-admin', 'supplier-admin', 'supplier-user'];
}

export function accessibleUserScope(actor: User, user: User): boolean {
  if (actor.role === 'organization-admin') return user.organizationId === actor.organizationId;
  if (actor.role === 'partner-admin') return user.partnerId === actor.partnerId || (!!user.supplierId && getAdminScope(actor).suppliers.some((supplier) => supplier.id === user.supplierId));
  return user.permittedFacilityIds.some((id) => actor.permittedFacilityIds.includes(id));
}

export function removeDemoRecord(collection: 'suppliers' | 'facilities' | 'reportingCycles' | 'reportingAssignments' | 'users', id: string): boolean {
  return removeRecord(collection, id);
}

export function createPartner(actor: User, values: Omit<Partner, 'id'>): Partner | undefined {
  const partner: Partner = { ...values, id: nextId('partner', getRecords('partners').map((item) => item.id)) };
  if (!upsertRecord('partners', partner)) return undefined;
  logAdminActivity(actor, 'partner-created', 'partner', partner.id, `Created partner ${partner.name}`);
  return partner;
}

export function updatePartner(actor: User, partner: Partner): boolean {
  if (!upsertRecord('partners', partner)) return false;
  logAdminActivity(actor, 'partner-updated', 'partner', partner.id, `Updated partner ${partner.name}`);
  return true;
}

/** One partner with what sits under it, as far as the viewer may see. Completion counts the open cycles only. */
export interface PartnerSummary {
  partner: Partner;
  suppliers: Supplier[];
  facilities: Facility[];
  admins: User[];
  reports: WageReport[];
  /** Facility assignments in open cycles, and how many of them have a submitted or approved report. */
  openAssignments: number;
  openCompleted: number;
  waitingReview: number;
  /** Facilities whose latest assessment is below the living-wage benchmark. */
  belowBenchmark: number;
}

/** Partners the viewer may see (all in the organization for organization staff, their own for a partner admin). */
export function getPartnerSummaries(user: User | null): PartnerSummary[] {
  if (!user || user.role.startsWith('supplier')) return [];
  const scope = getAdminScope(user);
  const cycles = new Map(getRecords('reportingCycles').map((cycle) => [cycle.id, cycle]));
  const reports = getRecords('wageReports');
  const reportByAssignment = new Map(reports.map((report) => [report.assignmentId, report]));
  const assessmentByReport = new Map(getRecords('wageAssessments').map((assessment) => [assessment.reportId, assessment]));
  const users = getRecords('users');
  const startOf = (report: WageReport) => cycles.get(report.cycleId)?.startDate ?? '';
  return getRecords('partners')
    .filter((partner) => !user.partnerId || partner.id === user.partnerId)
    .map((partner) => {
      const suppliers = scope.suppliers.filter((supplier) => supplier.partnerId === partner.id);
      const supplierIds = new Set(suppliers.map((supplier) => supplier.id));
      const facilities = scope.facilities.filter((facility) => supplierIds.has(facility.supplierId));
      const facilityIds = new Set(facilities.map((facility) => facility.id));
      const open = scope.assignments.filter((assignment) => facilityIds.has(assignment.facilityId) && cycles.get(assignment.cycleId)?.status === 'open');
      const partnerReports = reports.filter((report) => supplierIds.has(report.supplierId) && facilityIds.has(report.facilityId));
      const belowBenchmark = facilities.filter((facility) => {
        const latest = partnerReports.filter((report) => report.facilityId === facility.id && assessmentByReport.has(report.id)).sort((a, b) => startOf(b).localeCompare(startOf(a)))[0];
        return latest ? assessmentByReport.get(latest.id)?.status === 'below' : false;
      }).length;
      return {
        partner, suppliers, facilities, reports: partnerReports,
        admins: users.filter((item) => item.role === 'partner-admin' && item.partnerId === partner.id),
        openAssignments: open.length,
        openCompleted: open.filter((assignment) => isReportComplete(reportByAssignment.get(assignment.id)?.status)).length,
        waitingReview: partnerReports.filter((report) => isAwaitingReview(report.status)).length,
        belowBenchmark,
      };
    });
}
