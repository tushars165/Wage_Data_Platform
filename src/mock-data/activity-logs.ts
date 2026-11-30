import type { ActivityLog } from '../shared/types';
export const activityLogs: ActivityLog[] = [
  { id: 'activity-001', actorId: 'user-partner-admin', action: 'cycle-assigned', entityType: 'facility', entityId: 'fac-001', summary: 'Assigned Porto Main Factory to 2026 Annual Wage Review', createdAt: '2026-01-12T09:00:00Z' },
  { id: 'activity-002', actorId: 'user-supplier-admin', action: 'report-submitted', entityType: 'report', entityId: 'report-001', summary: 'Submitted wage report for Porto Main Factory', createdAt: '2025-12-10T10:20:00Z' },
  { id: 'activity-003', actorId: 'user-org-admin', action: 'supplier-updated', entityType: 'supplier', entityId: 'sup-004', summary: 'Updated Lotus Stitching supplier profile', createdAt: '2026-02-15T15:40:00Z' },
  { id: 'activity-004', actorId: 'user-partner-admin', action: 'cycle-assigned', entityType: 'cycle', entityId: 'cycle-2025-01', summary: 'Opened 2025 H1 Wage Review and assigned facilities', createdAt: '2025-01-10T09:00:00Z' },
  { id: 'activity-005', actorId: 'user-supplier-admin', action: 'report-submitted', entityType: 'report', entityId: 'report-006', summary: 'Submitted wage report for Porto Main Factory (2025 H1)', createdAt: '2025-06-05T09:15:00Z' },
  { id: 'activity-006', actorId: 'user-org-support', action: 'report-returned', entityType: 'report', entityId: 'report-011', summary: 'Returned wage report for Ho Chi Minh Sewing Plant for corrections', createdAt: '2025-06-15T15:00:00Z' },
  { id: 'activity-007', actorId: 'user-partner-admin', action: 'cycle-assigned', entityType: 'facility', entityId: 'fac-021', summary: 'Assigned Johannesburg Garment Unit to 2025 H2 Wage Review', createdAt: '2025-07-14T10:30:00Z' },
  { id: 'activity-008', actorId: 'user-supplier-admin', action: 'report-submitted', entityType: 'report', entityId: 'report-014', summary: 'Submitted wage report for Braga Knitting Mill (2025 H2)', createdAt: '2025-12-03T10:00:00Z' },
  { id: 'activity-009', actorId: 'user-org-admin', action: 'supplier-updated', entityType: 'supplier', entityId: 'sup-006', summary: 'Updated Coastal Threads supplier profile', createdAt: '2026-03-05T11:20:00Z' },
  { id: 'activity-010', actorId: 'user-org-admin', action: 'report-approved', entityType: 'report', entityId: 'report-006', summary: 'Approved wage report for Porto Main Factory (2025 H1)', createdAt: '2025-06-20T10:00:00Z' },
  { id: 'activity-011', actorId: 'user-org-admin', action: 'report-returned', entityType: 'report', entityId: 'report-005', summary: 'Returned wage report for Ho Chi Minh Sewing Plant for corrections', createdAt: '2026-05-02T08:40:00Z' },
  { id: 'activity-012', actorId: 'user-supplier-admin', action: 'action-plan-updated', entityType: 'action-plan', entityId: 'plan-001', summary: 'Updated action plan for Braga Knitting Mill', createdAt: '2026-04-02T11:30:00Z' },
];
