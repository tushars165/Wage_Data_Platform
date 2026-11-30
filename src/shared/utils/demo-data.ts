import type { ActivityLog, DemoSession, Facility, Organization, Partner, RegionalBenchmark, ReportingAssignment, ReportingCycle, Supplier, SupportingDocument, User, WageAssessment, WageReport } from '../types';
import { readSession } from '../../storage/local-storage';
import { getRecords } from '../services/records';

export const getCurrentDemoUser = (session?: DemoSession | null): User | undefined => {
  const current = session === undefined ? readSession() : session;
  return current ? getUsers().find((user) => user.id === current.userId) : undefined;
};
export const getUsers = (): User[] => getRecords('users');
export const getOrganizations = (): Organization[] => getRecords('organizations');
export const getPartners = (): Partner[] => getRecords('partners');
export const getSuppliers = (): Supplier[] => getRecords('suppliers');
export const getSupplierById = (id: string): Supplier | undefined => getSuppliers().find((supplier) => supplier.id === id);
export const getFacilities = (): Facility[] => getRecords('facilities');
export const getReportingCycles = (): ReportingCycle[] => getRecords('reportingCycles');
export const getReportingAssignments = (): ReportingAssignment[] => getRecords('reportingAssignments');
export const getWageReports = (): WageReport[] => getRecords('wageReports');
export const getWageAssessments = (): WageAssessment[] => getRecords('wageAssessments');
export const getRegionalBenchmarks = (): RegionalBenchmark[] => getRecords('regionalBenchmarks');
export const getSupportingDocuments = (): SupportingDocument[] => getRecords('supportingDocuments');
export const getActivityLogs = (): ActivityLog[] => getRecords('activityLogs');
