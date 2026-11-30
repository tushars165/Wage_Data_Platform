import { getAdminScope } from '../../modules/admin-portal/services/admin-data.service';
import { getRecords } from '../services/records';
import type { Permission, User } from '../types';
import { isAwaitingReview, isReportComplete } from '../utils/report-status';
import { getSupplierFacilityIds } from '../utils/supplier-scope';
import { overdueSteps } from '../services/action-plans';

/**
 * In-app notifications (M21), worked out from the shared records each time: nothing extra is stored on the server,
 * so they work the same in mock and API mode and always match the data. Which ones were read is a per-browser
 * preference (`wage-platform:notifications-read:<user id>`).
 */
export type NotificationKind = 'review-waiting' | 'report-returned' | 'report-approved' | 'report-due' | 'report-overdue' | 'cycle-due' | 'plan-overdue';
export interface AppNotification {
  /** Changes when the underlying event happens again (a resubmission notifies again). */
  id: string;
  kind: NotificationKind;
  tone: 'info' | 'success' | 'warning' | 'danger';
  /** ISO date or date-time used for ordering and display. */
  date: string;
  link: string;
  params: Record<string, string | number>;
}

const DAY = 86_400_000;
const today = () => new Date(new Date().toDateString()).getTime();
const daysUntil = (isoDate: string) => Math.round((new Date(`${isoDate}T00:00:00`).getTime() - today()) / DAY);
/** Deadlines this close are mentioned. */
export const DUE_SOON_DAYS = 14;

export function buildNotifications(user: User | null, permissions: Permission[]): AppNotification[] {
  if (!user) return [];
  const isSupplier = user.role.startsWith('supplier');
  const allFacilities = getRecords('facilities');
  const facilities = isSupplier
    ? (() => { const ids = getSupplierFacilityIds(user, allFacilities); return allFacilities.filter((item) => item.supplierId === user.supplierId && ids.has(item.id)); })()
    : getAdminScope(user).facilities;
  const facilityById = new Map(facilities.map((item) => [item.id, item]));
  const cycles = new Map(getRecords('reportingCycles').map((item) => [item.id, item]));
  const reports = getRecords('wageReports').filter((item) => facilityById.has(item.facilityId) && (!isSupplier || item.supplierId === user.supplierId));
  const reportByAssignment = new Map(reports.map((item) => [item.assignmentId, item]));
  const assignments = getRecords('reportingAssignments').filter((item) => facilityById.has(item.facilityId));
  const items: AppNotification[] = [];
  const facilityName = (id: string) => facilityById.get(id)?.name ?? id;
  const cycleName = (id: string) => cycles.get(id)?.name ?? id;

  if (isSupplier) {
    for (const report of reports) {
      const params = { facility: facilityName(report.facilityId), cycle: cycleName(report.cycleId), comment: report.reviewComment ?? '' };
      if (report.status === 'returned') items.push({ id: `returned:${report.id}:${report.reviewedAt ?? report.updatedAt}`, kind: 'report-returned', tone: 'danger', date: report.reviewedAt ?? report.updatedAt, link: `/supplier/reports/${report.id}`, params });
      if (report.status === 'approved') items.push({ id: `approved:${report.id}:${report.reviewedAt ?? report.updatedAt}`, kind: 'report-approved', tone: 'success', date: report.reviewedAt ?? report.updatedAt, link: `/supplier/assessments?reportId=${encodeURIComponent(report.id)}`, params });
    }
    for (const assignment of assignments) {
      const cycle = cycles.get(assignment.cycleId);
      const report = reportByAssignment.get(assignment.id);
      if (!cycle || cycle.status !== 'open' || isReportComplete(report?.status) || report?.status === 'returned') continue;
      const days = daysUntil(cycle.dueDate);
      if (days > DUE_SOON_DAYS) continue;
      const link = report ? `/supplier/reports/${report.id}` : `/supplier/reports/new?assignmentId=${encodeURIComponent(assignment.id)}`;
      items.push({ id: `${days < 0 ? 'overdue' : 'due'}:${assignment.id}`, kind: days < 0 ? 'report-overdue' : 'report-due', tone: days < 0 ? 'danger' : 'warning', date: cycle.dueDate, link, params: { facility: facilityName(assignment.facilityId), cycle: cycle.name, days: Math.abs(days) } });
    }
  } else {
    if (permissions.includes('review-reports')) {
      for (const report of reports.filter((item) => isAwaitingReview(item.status))) {
        items.push({ id: `review:${report.id}:${report.submittedAt ?? report.updatedAt}`, kind: 'review-waiting', tone: 'info', date: report.submittedAt ?? report.updatedAt, link: `/admin/reports/${report.id}`, params: { facility: facilityName(report.facilityId), cycle: cycleName(report.cycleId) } });
      }
    }
    for (const cycle of cycles.values()) {
      if (cycle.status !== 'open') continue;
      const days = daysUntil(cycle.dueDate);
      if (days > DUE_SOON_DAYS) continue;
      const missing = assignments.filter((item) => item.cycleId === cycle.id && !isReportComplete(reportByAssignment.get(item.id)?.status)).length;
      if (missing === 0) continue;
      items.push({ id: `cycle:${cycle.id}:${days < 0 ? 'overdue' : 'due'}:${missing}`, kind: 'cycle-due', tone: days < 0 ? 'danger' : 'warning', date: cycle.dueDate, link: permissions.includes('assign-cycles') ? '/admin/reporting-cycles' : '/admin/reports', params: { cycle: cycle.name, count: missing, days } });
    }
  }

  const plansLink = isSupplier ? '/supplier/action-plans' : '/admin/action-plans';
  for (const plan of getRecords('actionPlans').filter((item) => facilityById.has(item.facilityId) && (!isSupplier || item.supplierId === user.supplierId))) {
    const late = overdueSteps(plan);
    if (late.length) items.push({ id: `plan:${plan.id}:${late.map((step) => step.id).join(',')}`, kind: 'plan-overdue', tone: 'warning', date: late[0].dueDate, link: plansLink, params: { facility: facilityName(plan.facilityId), count: late.length } });
  }
  return items.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 30);
}

const readKey = (userId: string) => `wage-platform:notifications-read:${userId}`;

export function readNotificationIds(userId: string): Set<string> {
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(readKey(userId)) ?? '[]');
    return new Set(Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []);
  } catch { return new Set(); }
}

/** Remembers read notifications; only ids still current are kept, so the list stays small. */
export function markNotificationsRead(userId: string, ids: string[], current: AppNotification[]): void {
  try {
    const live = new Set(current.map((item) => item.id));
    const next = [...new Set([...readNotificationIds(userId), ...ids])].filter((id) => live.has(id));
    window.localStorage.setItem(readKey(userId), JSON.stringify(next));
  } catch { /* A preference only: unavailable storage means notifications show as unread. */ }
}
