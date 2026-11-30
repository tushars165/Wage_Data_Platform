import { useEffect, useState } from 'react';
import type { Permission, UserRole } from '../types';
import { getRolePermissions, ROLE_PERMISSIONS_CHANGE_EVENT } from '../utils/role-permissions';

export function useRolePermissions(role?: UserRole): Permission[] {
  const [, setVersion] = useState(0);
  useEffect(() => {
    const refresh = () => setVersion((version) => version + 1);
    window.addEventListener(ROLE_PERMISSIONS_CHANGE_EVENT, refresh);
    window.addEventListener('storage', refresh);
    return () => { window.removeEventListener(ROLE_PERMISSIONS_CHANGE_EVENT, refresh); window.removeEventListener('storage', refresh); };
  }, []);
  return role ? getRolePermissions(role) : [];
}
