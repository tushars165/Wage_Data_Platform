import type { User } from '../types';

/**
 * Who may record which activity-log entries. Workflow events (sign-in, submitting and reviewing reports) are written
 * by the server from what actually happened, so nobody can record them by hand. The screens record the other
 * entries; staff actions can only be recorded by staff. The server enforces this (server/src/access.ts).
 */
export const SERVER_ACTIVITY_ACTIONS = [
  'login', 'report-submitted', 'report-approved', 'report-returned', 'assessments-completed', 'profile-updated', 'password-changed',
] as const;

/** Entries any signed-in user may record about their own work. */
export const SHARED_ACTIONS = ['action-plan-updated'] as const;

/** Entries only organization and partner staff may record. */
export const STAFF_ACTIONS = [
  'partner-created', 'partner-updated', 'supplier-created', 'supplier-updated', 'facility-created', 'facility-updated', 'cycle-created', 'cycle-assigned', 'facilities-assigned',
  'user-created', 'user-updated', 'benchmark-created', 'benchmark-updated', 'benchmark-deleted', 'benchmarks-imported',
  'methodology-created', 'methodology-updated', 'methodology-published', 'methodology-deleted',
  'template-created', 'template-updated', 'template-published', 'template-deleted',
] as const;

const serverOnly = new Set<string>(SERVER_ACTIVITY_ACTIONS);
const shared = new Set<string>(SHARED_ACTIONS);
const staff = new Set<string>(STAFF_ACTIONS);

/** Why `user` may not record an entry with this action, or null when they may. */
export function activityActionProblem(user: Pick<User, 'role'>, action: string): string | null {
  if (serverOnly.has(action)) return `"${action}" entries are recorded by the server.`;
  if (shared.has(action)) return null;
  if (staff.has(action)) return user.role.startsWith('supplier') ? `Only organization and partner staff can record "${action}".` : null;
  return `"${action}" is not an activity that can be recorded.`;
}
