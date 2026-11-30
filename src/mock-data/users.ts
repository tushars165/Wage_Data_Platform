import type { User } from '../shared/types';

export const users: User[] = [
  { id: 'user-org-admin', name: 'Morgan Lee', email: 'org.admin@example.demo', role: 'organization-admin', organizationId: 'org-001', permittedFacilityIds: [] },
  { id: 'user-org-support', name: 'Jamie Patel', email: 'org.support@example.demo', role: 'organization-support', organizationId: 'org-001', permittedFacilityIds: ['fac-001','fac-005','fac-009'] },
  { id: 'user-partner-admin', name: 'Alex Chen', email: 'partner.admin@example.demo', role: 'partner-admin', partnerId: 'partner-001', organizationId: 'org-001', permittedFacilityIds: [] },
  { id: 'user-supplier-admin', name: 'Lin Wei', email: 'supplier.admin@example.demo', role: 'supplier-admin', supplierId: 'sup-001', permittedFacilityIds: ['fac-001','fac-002'] },
  { id: 'user-supplier-user', name: 'Ana Costa', email: 'supplier.user@example.demo', role: 'supplier-user', supplierId: 'sup-001', permittedFacilityIds: ['fac-001'] },
];
