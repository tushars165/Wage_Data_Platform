import { ROLE_PERMISSIONS } from '../constants';
import { getApiClient } from '../api/client';
import type { Permission, User, UserRole } from '../types';

/**
 * Role permissions that differ from the defaults in ROLE_PERMISSIONS (edited on the Roles page). Loaded from the
 * server with the other records and saved there (`/role-permissions`); the server enforces them on every request.
 */
const changeEvent = 'wage-platform:role-permissions-changed';
type Overrides = Partial<Record<UserRole, Permission[]>>;

let remoteOverrides: Overrides = {};

/** All current overrides. */
export function getRolePermissionOverrides(): Overrides {
  return { ...remoteOverrides };
}

/** Replaces the overrides with what the server sent. */
export function setRemoteRolePermissions(overrides: Overrides): void {
  remoteOverrides = { ...overrides };
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(changeEvent));
}

export function getRolePermissions(role: UserRole): Permission[] {
  const override = getRolePermissionOverrides()[role];
  return Array.isArray(override) ? override : ROLE_PERMISSIONS[role];
}

function update(role: UserRole, permissions: Permission[] | null): boolean {
  const previous = { ...remoteOverrides };
  const next = { ...remoteOverrides };
  if (permissions) next[role] = [...new Set(permissions)]; else delete next[role];
  setRemoteRolePermissions(next);
  // Imported lazily: remote-records imports this file.
  void import('../services/remote-records').then(({ enqueueRemoteTask }) => enqueueRemoteTask(
    () => getApiClient().saveRolePermissions(role, permissions),
    () => setRemoteRolePermissions(previous),
  ));
  return true;
}

export const saveRolePermissions = (role: UserRole, permissions: Permission[]): boolean => update(role, permissions);
export const resetRolePermissions = (role: UserRole): boolean => update(role, null);

export { changeEvent as ROLE_PERMISSIONS_CHANGE_EVENT };

/**
 * Reporting cycles are shared by every partner in the organization, so only organization staff with `assign-cycles`
 * may create, change or delete them. Partner staff with the permission still assign their facilities to cycles.
 */
export function canManageReportingCycles(user: Pick<User, 'role'> | null | undefined, permissions: Permission[]): boolean {
  return !!user && user.role.startsWith('organization') && permissions.includes('assign-cycles');
}

/** Organizations and partners are the top of the data model: only an organization admin creates or changes them. */
export function canManagePartners(user: Pick<User, 'role'> | null | undefined): boolean {
  return user?.role === 'organization-admin';
}
