import type { DocumentRequirement, MeasureCategory, MeasureDef, MeasureSection } from '../measures/types';
export type UserRole = 'organization-admin' | 'organization-support' | 'partner-admin' | 'supplier-admin' | 'supplier-user';
export type Permission = 'manage-suppliers' | 'manage-users' | 'manage-facilities' | 'assign-cycles' | 'view-reports' | 'view-partner-reports' | 'view-regional-analytics' | 'support-suppliers' | 'view-activity-logs' | 'manage-benchmarks' | 'manage-methodologies' | 'manage-templates' | 'review-reports' | 'view-impact-metrics';
/** `submitted` waits for review; a reviewer then sets `approved` or `returned` (the supplier corrects and submits again). */
export type ReportStatus = 'draft' | 'pending' | 'submitted' | 'returned' | 'approved';
export type OperatingModel = 'partner-managed' | 'organization-managed';

export interface Organization { id: string; name: string; country: string; }
export interface Partner { id: string; organizationId: string; name: string; country: string; /** When the record was created (set by the server). Absent on records from before it was kept. */ createdAt?: string; }
/** Who to contact at a supplier or facility. Each field is optional; empty values are left out. */
export interface ContactFields { contactName?: string; contactEmail?: string; contactPhone?: string; }
export interface Supplier extends ContactFields { id: string; partnerId: string; organizationId: string; name: string; country: string; operatingModel: OperatingModel; status: 'active' | 'inactive'; /** When the record was created (set by the server). Absent on records from before it was kept. */ createdAt?: string; }
export interface Facility extends ContactFields { id: string; supplierId: string; name: string; country: string; region: string; address: string; status: 'active' | 'inactive'; /** When the record was created (set by the server). Absent on records from before it was kept. */ createdAt?: string; }
export interface User { id: string; name: string; email: string; role: UserRole; organizationId?: string; partnerId?: string; supplierId?: string; permittedFacilityIds: string[]; active?: boolean; /** When the record was created (set by the server). Absent on records from before it was kept. */ createdAt?: string; }
export interface ReportingCycle { id: string; name: string; year: number; period: string; startDate: string; dueDate: string; status: 'open' | 'closed'; /** Version of the template every facility fills in for this cycle. Absent means the built-in template. */ templateVersion?: string; /** When the record was created (set by the server). Absent on records from before it was kept. */ createdAt?: string; }
export interface ReportingAssignment { id: string; facilityId: string; cycleId: string; assignedAt: string; }
export interface WorkerCategory { id: string; reportId: string; name: string; headcount: number; }
export interface WageComponent { id: string; reportId: string; kind: string; amount: number; currency: string; }
export interface WageReport { id: string; assignmentId: string; supplierId: string; facilityId: string; cycleId: string; status: ReportStatus; updatedAt: string; submittedAt?: string; workerCategories: WorkerCategory[]; /** Facility-wide summary amounts. */ wageComponents: WageComponent[]; /** Detailed answers: measure id -> worker category id -> value, with computed measures filled in. Absent on older reports. */ measureValues?: Record<string, Record<string, number>>; /** Version of the measure catalogue the answers were entered under. */ catalogueVersion?: string; /** Last review: the reviewer's note (required when returning), who reviewed and when. */ reviewComment?: string; reviewedBy?: string; reviewedAt?: string; /** When the record was created (set by the server). Absent on records from before it was kept. */ createdAt?: string; }
export interface WageAssessment { id: string; reportId: string; grossWage: number; netWage: number; benchmarkId: string; gapAmount: number; gapPercent: number; status: 'above' | 'near' | 'below'; illustrative: true; benchmarkMatch?: BenchmarkMatchLevel; benchmarkAmount?: number; benchmarkCurrency?: string; /** Which methodology and version produced this result. Absent on results saved before versions were recorded. */ methodologyId?: string; methodologyVersion?: string; /** Gross pay plus the in-kind value that counted under the methodology's cap. */ countedWage?: number; inKindCounted?: number; inKindCap?: number; }
/** How a benchmark was matched to a facility: its own region, or the country-wide fallback. */
export type BenchmarkMatchLevel = 'region' | 'country';
/** A living-wage figure for one place and one validity period. New publications add records; old ones are kept so past reports stay reproducible. */
export interface RegionalBenchmark { id: string; country: string; /** Empty means a country-wide figure. */ region: string; currency: string; monthlyLivingWage: number; /** ISO date, inclusive. */ effectiveFrom: string; /** ISO date, inclusive. Null means no end date yet. */ effectiveTo: string | null; source: string; notes?: string; origin?: 'sample' | 'upload' | 'manual'; illustrative: boolean; /** When the record was created (set by the server). Absent on records from before it was kept. */ createdAt?: string; }
/** A methodology version created in the app. Drafts can be edited; a published version never changes, so results made with it stay reproducible. Built-in versions live in code and have no record. */
export interface MethodologyVersionRecord { id: string; methodologyId: string; /** x.y.z */ version: string; status: 'draft' | 'published'; nearBandPercent: number; inKindCapPercent: number; /** Absent on versions saved before 2.0.0: gross. */ wageBasis?: 'gross' | 'take-home'; /** Absent: false. */ excludeOvertime?: boolean; /** What changed and why. */ notes: string; basedOnVersion?: string; createdBy: string; createdAt: string; updatedAt: string; publishedBy?: string; publishedAt?: string; }
/** A template version created in the app. Drafts can be edited; a published version never changes, so reports filled under it stay readable. The built-in template lives in code and has no record. */
export interface TemplateVersionRecord { id: string; /** x.y.z */ version: string; status: 'draft' | 'published'; name: string; notes: string; categories: MeasureCategory[]; sections: MeasureSection[]; measures: MeasureDef[]; /** Kinds of supporting documents this template asks for. */ documents?: DocumentRequirement[]; basedOnVersion?: string; createdBy: string; createdAt: string; updatedAt: string; publishedBy?: string; publishedAt?: string; }
export interface SupportingDocument { id: string; reportId: string; category: string; fileName: string; mimeType: string; sizeBytes: number; addedAt: string; }
export type ActionPlanStatus = 'open' | 'in-progress' | 'done';
export interface ActionPlanStep { id: string; text: string; owner: string; /** ISO date. */ dueDate: string; done: boolean; }
/** Steps a supplier commits to for closing a facility's living-wage gap. */
export interface ActionPlan { id: string; supplierId: string; facilityId: string; /** The assessed report that showed the gap, if any. */ reportId?: string; title: string; status: ActionPlanStatus; /** ISO date the gap should be closed by. */ targetDate: string; steps: ActionPlanStep[]; notes?: string; createdBy: string; createdAt: string; updatedAt: string; }
export interface ActivityLog { id: string; actorId: string; action: string; entityType: string; entityId: string; summary: string; createdAt: string; }

/** Every shared record collection and its entity type. The mock repository, the API contract (`src/shared/api/contract.ts`) and the server all use this list. */
export interface CollectionTypes {
  organizations: Organization;
  partners: Partner;
  suppliers: Supplier;
  facilities: Facility;
  users: User;
  reportingCycles: ReportingCycle;
  reportingAssignments: ReportingAssignment;
  wageReports: WageReport;
  wageAssessments: WageAssessment;
  regionalBenchmarks: RegionalBenchmark;
  supportingDocuments: SupportingDocument;
  activityLogs: ActivityLog;
  methodologyVersions: MethodologyVersionRecord;
  templateVersions: TemplateVersionRecord;
  actionPlans: ActionPlan;
}

export interface DemoSession { userId: string; }
