import { isReportComplete, isReportLocked } from '../../../shared/utils/report-status';
import { getSupplierFacilityIds } from '../../../shared/utils/supplier-scope';
import { getActivityLogs, getFacilities, getReportingAssignments, getReportingCycles, getSuppliers, getWageReports } from '../../../shared/utils/demo-data';
import type { ActivityLog, Facility, ReportingAssignment, ReportingCycle, Supplier, User, WageReport } from '../../../shared/types';

export interface SupplierCycleRow {
  assignment: ReportingAssignment;
  facility: Facility;
  cycle: ReportingCycle;
  report?: WageReport;
}

export interface SupplierActivityItem { activity: ActivityLog; facilityName: string; report?: WageReport; }

export interface SupplierDashboardData {
  supplier?: Supplier;
  rows: SupplierCycleRow[];
  activities: SupplierActivityItem[];
  draftCount: number;
  submittedCount: number;
  awaitingActionCount: number;
  completionPercent: number;
}

export function getSupplierDashboardData(user: User | null): SupplierDashboardData {
  const empty: SupplierDashboardData = { rows: [], activities: [], draftCount: 0, submittedCount: 0, awaitingActionCount: 0, completionPercent: 0 };
  if (!user?.role.startsWith('supplier') || !user.supplierId) return empty;
  const allFacilities = getFacilities();
  const permitted = getSupplierFacilityIds(user, allFacilities);
  if (permitted.size === 0) return empty;

  const supplier = getSuppliers().find((item) => item.id === user.supplierId);
  if (!supplier) return empty;
  const facilityById = new Map(allFacilities.filter((facility) => facility.supplierId === supplier.id && permitted.has(facility.id)).map((facility) => [facility.id, facility]));
  const cycleById = new Map(getReportingCycles().map((cycle) => [cycle.id, cycle]));
  const reportByAssignment = new Map(getWageReports().filter((report) => report.supplierId === supplier.id).map((report) => [report.assignmentId, report]));
  const rows = getReportingAssignments().flatMap((assignment) => {
    const facility = facilityById.get(assignment.facilityId);
    const cycle = cycleById.get(assignment.cycleId);
    if (!facility || !cycle) return [];
    const report = reportByAssignment.get(assignment.id);
    if (report && (report.facilityId !== facility.id || report.cycleId !== cycle.id)) return [];
    return [{ assignment, facility, cycle, report }];
  }).sort((a, b) => Date.parse(a.cycle.dueDate) - Date.parse(b.cycle.dueDate));

  const reports = rows.flatMap((row) => row.report ? [row.report] : []);
  const reportIds = new Set(reports.map((report) => report.id));
  const facilityNames = new Map(rows.map((row) => [row.facility.id, row.facility.name]));
  const activities = getActivityLogs().filter((activity) =>
    (activity.entityType === 'report' && reportIds.has(activity.entityId)) ||
    (activity.entityType === 'facility' && facilityNames.has(activity.entityId)),
  ).map((activity) => ({
    activity,
    facilityName: facilityNames.get(activity.entityType === 'facility' ? activity.entityId : reports.find((report) => report.id === activity.entityId)?.facilityId ?? '') ?? '',
    report: reports.find((report) => report.id === activity.entityId),
  })).sort((a, b) => Date.parse(b.activity.createdAt) - Date.parse(a.activity.createdAt)).slice(0, 5);

  const draftCount = reports.filter((report) => report.status === 'draft').length;
  const submittedCount = reports.filter((report) => isReportComplete(report.status)).length;
  const awaitingActionCount = reports.filter((report) => report.status === 'pending' || report.status === 'returned').length;
  return {
    supplier,
    rows,
    activities,
    draftCount,
    submittedCount,
    awaitingActionCount,
    completionPercent: rows.length ? Math.round((submittedCount / rows.length) * 100) : 0,
  };
}

export function getReportAction(report?: WageReport): 'start' | 'continue' | 'view' | 'review' | 'closed' {
  if (!report) return 'start';
  if (report.status === 'draft') return 'continue';
  if (isReportLocked(report.status)) return 'view';
  return 'review';
}

export function getDaysUntil(date: string, today = new Date()): number {
  const due = new Date(`${date}T00:00:00`);
  const current = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.ceil((due.getTime() - current.getTime()) / 86_400_000);
}

export interface FacilityProgress { facilityId: string; name: string; location: string; total: number; submitted: number; percent: number; }

/** Per-facility reporting progress across the supplier's assigned cycles. */
export function getFacilityProgress(rows: SupplierCycleRow[]): FacilityProgress[] {
  const byFacility = new Map<string, FacilityProgress>();
  rows.forEach((row) => {
    const current = byFacility.get(row.facility.id) ?? { facilityId: row.facility.id, name: row.facility.name, location: `${row.facility.region}, ${row.facility.country}`, total: 0, submitted: 0, percent: 0 };
    current.total += 1;
    if (isReportComplete(row.report?.status)) current.submitted += 1;
    byFacility.set(row.facility.id, current);
  });
  return [...byFacility.values()].map((item) => ({ ...item, percent: item.total ? Math.round((item.submitted / item.total) * 100) : 0 })).sort((a, b) => a.percent - b.percent || a.name.localeCompare(b.name));
}
