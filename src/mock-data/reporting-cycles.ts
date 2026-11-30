import type { ReportingAssignment, ReportingCycle } from '../shared/types';

export const reportingCycles: ReportingCycle[] = [
  { id: 'cycle-2026-01', name: '2026 Annual Wage Review', year: 2026, period: 'Annual', startDate: '2026-01-01', dueDate: '2026-12-15', status: 'open' },
  { id: 'cycle-2025-02', name: '2025 H2 Wage Review', year: 2025, period: 'July–December', startDate: '2025-07-01', dueDate: '2025-12-20', status: 'closed' },
  { id: 'cycle-2025-01', name: '2025 H1 Wage Review', year: 2025, period: 'January–June', startDate: '2025-01-01', dueDate: '2025-06-20', status: 'closed' },
];
export const reportingAssignments: ReportingAssignment[] = [
  { id: 'assign-001', facilityId: 'fac-001', cycleId: 'cycle-2026-01', assignedAt: '2026-01-12' },
  { id: 'assign-002', facilityId: 'fac-002', cycleId: 'cycle-2026-01', assignedAt: '2026-01-12' },
  { id: 'assign-003', facilityId: 'fac-005', cycleId: 'cycle-2026-01', assignedAt: '2026-01-14' },
  { id: 'assign-004', facilityId: 'fac-009', cycleId: 'cycle-2026-01', assignedAt: '2026-01-16' },
  { id: 'assign-005', facilityId: 'fac-013', cycleId: 'cycle-2026-01', assignedAt: '2026-01-18' },
  { id: 'assign-006', facilityId: 'fac-017', cycleId: 'cycle-2026-01', assignedAt: '2026-01-20' },
  { id: 'assign-007', facilityId: 'fac-021', cycleId: 'cycle-2026-01', assignedAt: '2026-01-22' },
  { id: 'assign-008', facilityId: 'fac-001', cycleId: 'cycle-2025-02', assignedAt: '2025-07-10' },
  { id: 'assign-009', facilityId: 'fac-005', cycleId: 'cycle-2025-02', assignedAt: '2025-07-10' },
  { id: 'assign-010', facilityId: 'fac-001', cycleId: 'cycle-2025-01', assignedAt: '2025-01-10' },
  { id: 'assign-011', facilityId: 'fac-002', cycleId: 'cycle-2025-01', assignedAt: '2025-01-10' },
  { id: 'assign-012', facilityId: 'fac-005', cycleId: 'cycle-2025-01', assignedAt: '2025-01-13' },
  { id: 'assign-013', facilityId: 'fac-009', cycleId: 'cycle-2025-01', assignedAt: '2025-01-13' },
  { id: 'assign-014', facilityId: 'fac-013', cycleId: 'cycle-2025-01', assignedAt: '2025-01-15' },
  { id: 'assign-015', facilityId: 'fac-017', cycleId: 'cycle-2025-01', assignedAt: '2025-01-15' },
  { id: 'assign-016', facilityId: 'fac-021', cycleId: 'cycle-2025-01', assignedAt: '2025-01-17' },
  { id: 'assign-017', facilityId: 'fac-002', cycleId: 'cycle-2025-02', assignedAt: '2025-07-10' },
  { id: 'assign-018', facilityId: 'fac-009', cycleId: 'cycle-2025-02', assignedAt: '2025-07-11' },
  { id: 'assign-019', facilityId: 'fac-013', cycleId: 'cycle-2025-02', assignedAt: '2025-07-11' },
  { id: 'assign-020', facilityId: 'fac-017', cycleId: 'cycle-2025-02', assignedAt: '2025-07-14' },
  { id: 'assign-021', facilityId: 'fac-021', cycleId: 'cycle-2025-02', assignedAt: '2025-07-14' },
];
