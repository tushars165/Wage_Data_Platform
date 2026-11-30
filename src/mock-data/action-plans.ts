import type { ActionPlan } from '../shared/types';

/** Sample action plans for facilities whose last assessment was below the illustrative living-wage benchmark. */
export const actionPlans: ActionPlan[] = [
  {
    id: 'plan-001', supplierId: 'sup-001', facilityId: 'fac-002', reportId: 'report-007', title: 'Close the living-wage gap at Braga Knitting Mill', status: 'in-progress', targetDate: '2026-12-31',
    steps: [
      { id: 'plan-001-step-1', text: 'Review the pay scale for production workers', owner: 'HR manager', dueDate: '2026-03-31', done: true },
      { id: 'plan-001-step-2', text: 'Raise base pay for the lowest grade by 5%', owner: 'Plant director', dueDate: '2026-07-01', done: false },
      { id: 'plan-001-step-3', text: 'Add a monthly transport allowance', owner: 'HR manager', dueDate: '2026-10-01', done: false },
    ],
    notes: 'Illustrative sample plan.', createdBy: 'user-supplier-admin', createdAt: '2026-01-15T09:00:00Z', updatedAt: '2026-04-02T11:30:00Z',
  },
  {
    id: 'plan-002', supplierId: 'sup-004', facilityId: 'fac-013', reportId: 'report-004', title: 'Living-wage roadmap for Tiruppur Stitching Unit', status: 'open', targetDate: '2027-06-30',
    steps: [
      { id: 'plan-002-step-1', text: 'Agree the wage increase budget with the buyer', owner: 'Finance lead', dueDate: '2026-09-30', done: false },
      { id: 'plan-002-step-2', text: 'Introduce a productivity bonus for line workers', owner: 'Operations manager', dueDate: '2026-12-31', done: false },
    ],
    createdBy: 'user-org-admin', createdAt: '2026-05-10T08:00:00Z', updatedAt: '2026-05-10T08:00:00Z',
  },
];
