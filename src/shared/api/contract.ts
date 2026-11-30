import type { CollectionTypes, Permission, User, UserRole } from '../types';
import type { ClientEventName, EventProps, ImpactResponse, KpiKey } from '../impact/types';

/**
 * API CONTRACT, v1. The single description of what the frontend expects from the backend.
 * `http-client.ts` calls it and the server (`server/src/api.ts`, served by app/api) implements it.
 * Entity shapes come from `src/shared/types`, so the frontend and the server cannot drift apart.
 */

export const API_VERSION = 'v1';

/** A record collection the API serves. Same keys as `CollectionTypes`. */
export type Collection = keyof CollectionTypes;
export type EntityOf<C extends Collection> = CollectionTypes[C];

/** URL path segment for each collection: `GET /api/v1/{path}`. Kebab-case, plural. */
export const RESOURCE_PATHS: { [C in Collection]: string } = {
  organizations: 'organizations',
  partners: 'partners',
  suppliers: 'suppliers',
  facilities: 'facilities',
  users: 'users',
  reportingCycles: 'reporting-cycles',
  reportingAssignments: 'reporting-assignments',
  wageReports: 'wage-reports',
  wageAssessments: 'wage-assessments',
  regionalBenchmarks: 'regional-benchmarks',
  supportingDocuments: 'supporting-documents',
  activityLogs: 'activity-logs',
  methodologyVersions: 'methodology-versions',
  templateVersions: 'template-versions',
  actionPlans: 'action-plans',
};

export const COLLECTIONS = Object.keys(RESOURCE_PATHS) as Collection[];

/**
 * Endpoints, relative to `/api/v1` on the app's own origin:
 *
 *   POST   /auth/login              LoginRequest      -> LoginResponse   (sets the httpOnly session cookie)
 *   POST   /auth/logout                               -> 204
 *   GET    /auth/me                                   -> User
 *   PUT    /auth/me                 ProfileUpdate     -> User            (the caller's own display name; no manage-users needed)
 *   POST   /auth/change-password    ChangePasswordRequest -> 204         (needs the current password; signs out the user's other sessions)
 *   POST   /auth/forgot-password    { email }         -> 204             (always 204, so it cannot be used to find accounts)
 *   GET    /auth/password-token?token=               -> PasswordTokenInfo
 *   POST   /auth/set-password       { token, password } -> 204           (reset or invitation; signs out other sessions)
 *   GET    /records                                   -> RecordsSnapshot  (every collection the caller may see, in one request)
 *   GET    /{resource}                                -> ListResponse<Entity>   (only what the caller may see)
 *   GET    /{resource}/{id}                           -> Entity
 *   PUT    /{resource}/{id}         Entity            -> Entity          (create or replace; the response is what was stored)
 *   DELETE /{resource}/{id}                           -> 204
 *   GET    /role-permissions                          -> RolePermissionOverrides
 *   PUT    /role-permissions/{role} { permissions }   -> 204             (`permissions: null` restores the default)
 *   PUT    /supporting-documents/{id}/file  raw bytes -> 204             (Content-Type must match the record)
 *   GET    /supporting-documents/{id}/file            -> raw bytes
 *   POST   /demo/reset                                -> 204             (demo builds only: restore the sample data)
 *   POST   /events                  { event, props }  -> 204             (browser-only usage events; see src/shared/impact/events.ts)
 *   GET    /impact?scope=all|{partnerId}              -> ImpactResponse  (organization and partner admins; partner admins see their own partner)
 *   PUT    /impact/baselines/{kpiKey} KpiBaselineInput -> 204            (organization admins)
 *
 * Every request that changes something must send the CSRF_HEADER. PUT and DELETE may send `If-Match: "<version>"`
 * (see record-version.ts): if the record changed since the caller loaded it, the server answers 409 `conflict`.
 * Errors use ApiErrorBody.
 */
export interface ListResponse<T> { items: T[]; }

/** A "before the platform" value for a KPI. `scope` is `all` or a partner ID. */
export interface KpiBaselineInput { scope: string; value: number; source: string; sample?: boolean; }

export interface LoginRequest { email: string; password: string; }
export interface LoginResponse { user: User; }
/** What a signed-in user may change about their own account. Role, email and scope stay with administrators. */
export interface ProfileUpdate { name: string; }
export interface ChangePasswordRequest { currentPassword: string; newPassword: string; }
export interface PasswordTokenInfo { purpose: 'reset' | 'invite'; email: string; name: string; role: UserRole; }
/** Role permissions changed from the defaults in ROLE_PERMISSIONS. Roles not listed use the defaults. */
export type RolePermissionOverrides = Partial<Record<UserRole, Permission[]>>;

/** Everything the app loads after sign-in, in one response. */
export interface RecordsSnapshot { records: { [C in Collection]: EntityOf<C>[] }; rolePermissions: RolePermissionOverrides; }

/** Header every state-changing request carries. Browsers cannot add it to cross-site form posts, which blocks CSRF. */
export const CSRF_HEADER = 'x-wage-platform';
export const CSRF_HEADER_VALUE = '1';
/** Largest supporting-document file the server accepts. */
export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;

export type ApiErrorCode =
  | 'invalid-credentials' // 401 on /auth/login
  | 'unauthorized'        // 401: missing or expired token
  | 'forbidden'           // 403
  | 'not-found'           // 404
  | 'conflict'            // 409
  | 'validation'          // 400 / 413 / 422
  | 'rate-limited'        // 429
  | 'server'              // 5xx or a response that breaks the contract
  | 'network'             // no response at all
  | 'timeout';

/** JSON body the server sends with every non-2xx response. */
export interface ApiErrorBody { code: ApiErrorCode; message: string; details?: unknown; }

export class ApiError extends Error {
  readonly code: ApiErrorCode;
  readonly status: number;
  readonly details?: unknown;

  constructor(code: ApiErrorCode, message: string, options: { status?: number; details?: unknown } = {}) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = options.status ?? 0;
    this.details = options.details;
  }
}

export const isApiError = (value: unknown): value is ApiError => value instanceof ApiError;

/** Options for writes. `expectedVersion` is the record's version when the caller loaded it (record-version.ts). */
export interface WriteOptions { expectedVersion?: string; }

/** What the API client offers. Screens depend on this interface, never on fetch. */
export interface ApiClient {
  login(request: LoginRequest): Promise<LoginResponse>;
  logout(): Promise<void>;
  /** The signed-in user, or ApiError `unauthorized`. */
  me(): Promise<User>;
  /** Changes the signed-in user's own profile and returns the stored user. */
  updateProfile(update: ProfileUpdate): Promise<User>;
  /** Changes the signed-in user's password. `invalid-credentials` when the current password is wrong. */
  changePassword(request: ChangePasswordRequest): Promise<void>;
  requestPasswordReset(email: string): Promise<void>;
  checkPasswordToken(token: string): Promise<PasswordTokenInfo>;
  setPassword(token: string, password: string): Promise<void>;
  /** Every collection the caller may see, plus role permissions, in one request. */
  loadAll(): Promise<RecordsSnapshot>;
  list<C extends Collection>(collection: C): Promise<EntityOf<C>[]>;
  get<C extends Collection>(collection: C, id: string): Promise<EntityOf<C>>;
  put<C extends Collection>(collection: C, record: EntityOf<C> & { id: string }, options?: WriteOptions): Promise<EntityOf<C>>;
  remove(collection: Collection, id: string, options?: WriteOptions): Promise<void>;
  getRolePermissions(): Promise<RolePermissionOverrides>;
  saveRolePermissions(role: UserRole, permissions: Permission[] | null): Promise<void>;
  uploadDocumentFile(id: string, file: Blob): Promise<void>;
  downloadDocumentFile(id: string): Promise<Blob | undefined>;
  /** Restores the sample data. Demo builds only; the caller stays signed in. */
  resetDemo(): Promise<void>;
  /** Records a usage event only the browser knows about (impact metrics). */
  trackEvent(event: ClientEventName, props: EventProps): Promise<void>;
  /** Impact KPIs for the organization (`all`) or one partner. Omit `scope` for the caller's default. */
  getImpact(scope?: string): Promise<ImpactResponse>;
  saveKpiBaseline(kpiKey: KpiKey, baseline: KpiBaselineInput): Promise<void>;
}
