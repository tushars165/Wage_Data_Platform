import { Navigate } from 'react-router-dom';
import type { ReactNode } from 'react';
import { useSession } from '../providers/SessionProvider';
import type { Permission } from '../../shared/types';
import { useRolePermissions } from '../../shared/hooks/use-role-permissions';

export function RequirePermission({ permission, children }: { permission: Permission; children: ReactNode }) {
  const { user } = useSession();
  const permissions = useRolePermissions(user?.role);
  const isAllowed = !!user && permissions.includes(permission);
  return isAllowed ? children : <Navigate to={user?.role.startsWith('supplier') ? '/supplier/dashboard' : '/admin/dashboard'} replace />;
}
