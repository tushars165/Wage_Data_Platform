import type { Permission, UserRole } from '../types';

export const ROLE_LABELS: Record<UserRole, string> = {
  'organization-admin': 'Organization Admin', 'organization-support': 'Organization Support',
  'partner-admin': 'Partner Admin', 'supplier-admin': 'Supplier Admin', 'supplier-user': 'Supplier User',
};

export const ALL_PERMISSIONS: Permission[] = ['manage-suppliers', 'manage-users', 'manage-facilities', 'assign-cycles', 'view-reports', 'view-partner-reports', 'view-regional-analytics', 'support-suppliers', 'view-activity-logs', 'manage-benchmarks', 'manage-methodologies', 'manage-templates', 'review-reports', 'view-impact-metrics'];

export const ROLE_PERMISSIONS: Record<UserRole, Permission[]> = {
  'organization-admin': ['manage-suppliers', 'manage-users', 'manage-facilities', 'assign-cycles', 'view-reports', 'view-partner-reports', 'view-regional-analytics', 'support-suppliers', 'view-activity-logs', 'manage-benchmarks', 'manage-methodologies', 'manage-templates', 'review-reports', 'view-impact-metrics'],
  'organization-support': ['view-reports', 'view-regional-analytics', 'support-suppliers', 'view-activity-logs', 'review-reports'],
  'partner-admin': ['manage-suppliers', 'manage-users', 'manage-facilities', 'assign-cycles', 'view-reports', 'view-partner-reports', 'view-regional-analytics', 'support-suppliers', 'view-activity-logs', 'review-reports', 'view-impact-metrics'],
  'supplier-admin': ['view-reports'],
  'supplier-user': ['view-reports'],
};

export const STORAGE_KEYS = { session: 'wage-platform:session', language: 'wage-platform:language', rememberedEmail: 'wage-platform:remembered-email', /** Legacy: removed on start (the session is an httpOnly cookie now). */ apiToken: 'wage-platform:api-token' } as const;
