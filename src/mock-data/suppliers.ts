import type { Supplier } from '../shared/types';

export const suppliers: Supplier[] = [
  { id: 'sup-001', partnerId: 'partner-001', organizationId: 'org-001', name: 'Northstar Textiles', country: 'Portugal', operatingModel: 'partner-managed', status: 'active' },
  { id: 'sup-002', partnerId: 'partner-001', organizationId: 'org-001', name: 'Riverbend Garments', country: 'Poland', operatingModel: 'partner-managed', status: 'active' },
  { id: 'sup-003', partnerId: 'partner-002', organizationId: 'org-001', name: 'Jade Apparel Works', country: 'China', operatingModel: 'partner-managed', status: 'active' },
  { id: 'sup-004', partnerId: 'partner-002', organizationId: 'org-001', name: 'Lotus Stitching', country: 'India', operatingModel: 'organization-managed', status: 'active' },
  { id: 'sup-005', partnerId: 'partner-002', organizationId: 'org-001', name: 'Meridian Clothing', country: 'Vietnam', operatingModel: 'organization-managed', status: 'active' },
  { id: 'sup-006', partnerId: 'partner-001', organizationId: 'org-001', name: 'Coastal Threads', country: 'South Africa', operatingModel: 'organization-managed', status: 'active' },
];
