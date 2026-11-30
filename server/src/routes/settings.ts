import { eq } from 'drizzle-orm';
import type { RolePermissionOverrides } from '../../../src/shared/api/contract';
import { ALL_PERMISSIONS } from '../../../src/shared/constants';
import type { Permission, UserRole } from '../../../src/shared/types';
import { permissionOverrides } from '../access';
import type { Database } from '../db/client';
import { rolePermissions } from '../db/schema';
import { ApiError } from '../errors';
import type { Route } from '../http';
import { requireUser } from '../sessions';

const ROLES: UserRole[] = ['organization-admin', 'organization-support', 'partner-admin', 'supplier-admin', 'supplier-user'];

/**
 * Role permissions (the Roles page). Everyone signed in can read them (the app uses them to show or hide screens);
 * only an organization admin can change them, and the organization-admin role always keeps "manage-users", so the
 * organization cannot lock itself out.
 */
export function settingsRoutes(db: Database): Route[] {
  return [
    {
      method: 'GET', path: '/role-permissions',
      async handler(request): Promise<RolePermissionOverrides> {
        await requireUser(db, request);
        return permissionOverrides(db);
      },
    },
    {
      method: 'PUT', path: '/role-permissions/:role',
      async handler(request) {
        const user = await requireUser(db, request);
        if (user.role !== 'organization-admin') throw new ApiError('forbidden', 'Only an organization admin can change role permissions.', { status: 403 });
        const role = request.params.role as UserRole;
        if (!ROLES.includes(role)) throw new ApiError('not-found', `There is no role "${request.params.role}".`, { status: 404 });
        const permissions = (await request.json<{ permissions?: unknown } | undefined>())?.permissions;
        if (permissions === null) {
          await db.delete(rolePermissions).where(eq(rolePermissions.role, role));
          return;
        }
        if (!Array.isArray(permissions) || permissions.some((item) => !ALL_PERMISSIONS.includes(item as Permission))) {
          throw new ApiError('validation', '`permissions` must be a list of known permissions, or null to restore the default.', { status: 400 });
        }
        const unique = [...new Set(permissions as Permission[])];
        if (role === 'organization-admin' && !unique.includes('manage-users')) throw new ApiError('conflict', 'The organization admin role must keep "manage-users".', { status: 409 });
        const now = new Date().toISOString();
        await db.insert(rolePermissions).values({ role, permissions: unique, updatedBy: user.id, updatedAt: now })
          .onConflictDoUpdate({ target: rolePermissions.role, set: { permissions: unique, updatedBy: user.id, updatedAt: now } });
      },
    },
  ];
}
