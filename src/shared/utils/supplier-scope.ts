import type { Facility, User } from '../types';

/**
 * Facility IDs a supplier-portal user may report for (demo scope, not a security boundary).
 * A Supplier Admin covers every active facility of their supplier, so facilities added later are included automatically.
 * A Supplier User is limited to their explicit permitted list.
 */
export function getSupplierFacilityIds(user: User | null | undefined, facilities: Facility[]): Set<string> {
  if (!user || !user.role.startsWith('supplier') || !user.supplierId) return new Set();
  const ids = new Set(user.permittedFacilityIds);
  if (user.role === 'supplier-admin') {
    facilities.filter((facility) => facility.supplierId === user.supplierId && facility.status === 'active').forEach((facility) => ids.add(facility.id));
  }
  return new Set([...ids].filter((id) => facilities.some((facility) => facility.id === id && facility.supplierId === user.supplierId)));
}
