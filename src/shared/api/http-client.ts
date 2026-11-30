import {
  API_VERSION, ApiError, CSRF_HEADER, CSRF_HEADER_VALUE, RESOURCE_PATHS,
  type ApiClient, type ApiErrorBody, type ChangePasswordRequest, type ProfileUpdate, type ApiErrorCode, type Collection, type EntityOf, type ListResponse, type LoginRequest,
  type KpiBaselineInput, type LoginResponse, type PasswordTokenInfo, type RecordsSnapshot, type RolePermissionOverrides, type WriteOptions,
} from './contract';
import type { Permission, User, UserRole } from '../types';
import type { ClientEventName, EventProps, ImpactResponse, KpiKey } from '../impact/types';

export interface HttpClientOptions {
  /** Server origin. Empty means the app's own origin (the API is part of the Next.js app). */
  baseUrl: string;
  /** Called when the server says the session is missing or expired, so the app can sign the user out. */
  onUnauthorized?: () => void;
  timeoutMs?: number;
  /** Injected in tests. Defaults to the global `fetch`. */
  fetchImpl?: typeof fetch;
}

const statusToCode = (status: number): ApiErrorCode => {
  if (status === 401) return 'unauthorized';
  if (status === 403) return 'forbidden';
  if (status === 404) return 'not-found';
  if (status === 409 || status === 412) return 'conflict';
  if (status === 429) return 'rate-limited';
  if (status === 400 || status === 413 || status === 422) return 'validation';
  return 'server';
};

const isErrorBody = (value: unknown): value is ApiErrorBody =>
  typeof value === 'object' && value !== null && typeof (value as ApiErrorBody).code === 'string' && typeof (value as ApiErrorBody).message === 'string';

interface RequestOptions { body?: unknown; raw?: Blob; headers?: Record<string, string>; expect?: 'json' | 'blob' | 'none'; notFoundIsUndefined?: boolean }

/**
 * Data source that talks to the real backend over the v1 REST contract. The session is an httpOnly cookie the page
 * cannot read; every request includes credentials, and state-changing requests carry the CSRF header.
 */
export function createHttpClient(options: HttpClientOptions): ApiClient {
  const root = `${options.baseUrl.replace(/\/+$/, '')}/api/${API_VERSION}`;
  const timeoutMs = options.timeoutMs ?? 15_000;
  const doFetch = options.fetchImpl ?? ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, init));

  async function request<T>(method: string, path: string, { body, raw, headers: extra, expect = 'json', notFoundIsUndefined }: RequestOptions = {}): Promise<T> {
    const headers: Record<string, string> = { Accept: expect === 'blob' ? '*/*' : 'application/json', ...extra };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (raw) headers['Content-Type'] = raw.type || 'application/octet-stream';
    if (method !== 'GET' && method !== 'HEAD') headers[CSRF_HEADER] = CSRF_HEADER_VALUE;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let response: Response;
    try {
      response = await doFetch(`${root}${path}`, {
        method, headers, credentials: 'include', signal: controller.signal,
        body: raw ?? (body === undefined ? undefined : JSON.stringify(body)),
      });
    } catch (error) {
      if (controller.signal.aborted) throw new ApiError('timeout', `The server did not answer within ${timeoutMs / 1000} seconds.`);
      throw new ApiError('network', 'The server could not be reached.', { details: error });
    } finally {
      clearTimeout(timer);
    }

    if (response.ok && expect === 'blob') return (await response.blob()) as T;
    // Unread bodies are discarded, so the browser does not keep the request open.
    if (response.status === 404 && notFoundIsUndefined) { void response.body?.cancel().catch(() => undefined); return undefined as T; }
    if (response.status === 204 || (response.ok && expect === 'none')) { void response.body?.cancel().catch(() => undefined); return undefined as T; }
    const text = await response.text();
    let payload: unknown = undefined;
    if (text) {
      try { payload = JSON.parse(text); } catch { if (response.ok) throw new ApiError('server', 'The server sent a response that is not JSON.', { status: response.status }); }
    }

    if (!response.ok) {
      const code = isErrorBody(payload) ? payload.code : statusToCode(response.status);
      if (code === 'unauthorized') options.onUnauthorized?.();
      // No contract error body on a 5xx usually means a proxy or gateway answered because the API itself is down.
      const fallback = response.status >= 500 ? 'The server is not responding. Try again in a moment.' : `Request failed with status ${response.status}.`;
      throw new ApiError(code, isErrorBody(payload) ? payload.message : fallback, {
        status: response.status, details: isErrorBody(payload) ? payload.details : payload,
      });
    }
    return payload as T;
  }

  const resource = (collection: Collection, id?: string) =>
    `/${RESOURCE_PATHS[collection]}${id === undefined ? '' : `/${encodeURIComponent(id)}`}`;
  const precondition = (writeOptions?: WriteOptions): Record<string, string> =>
    writeOptions?.expectedVersion ? { 'If-Match': `"${writeOptions.expectedVersion}"` } : {};

  return {
    login: (credentials: LoginRequest) => request<LoginResponse>('POST', '/auth/login', { body: credentials }),
    logout: () => request<void>('POST', '/auth/logout', { expect: 'none' }),
    me: () => request<User>('GET', '/auth/me'),
    updateProfile: (update: ProfileUpdate) => request<User>('PUT', '/auth/me', { body: update }),
    changePassword: (body: ChangePasswordRequest) => request<void>('POST', '/auth/change-password', { body, expect: 'none' }),
    requestPasswordReset: (email: string) => request<void>('POST', '/auth/forgot-password', { body: { email }, expect: 'none' }),
    checkPasswordToken: (token: string) => request<PasswordTokenInfo>('GET', `/auth/password-token?token=${encodeURIComponent(token)}`),
    setPassword: (token: string, password: string) => request<void>('POST', '/auth/set-password', { body: { token, password }, expect: 'none' }),
    async loadAll(): Promise<RecordsSnapshot> {
      const payload = await request<RecordsSnapshot>('GET', '/records');
      if (!payload || typeof payload.records !== 'object' || payload.records === null) throw new ApiError('server', 'GET /records did not return { records }.');
      return payload;
    },
    async list<C extends Collection>(collection: C): Promise<EntityOf<C>[]> {
      const payload = await request<ListResponse<EntityOf<C>>>('GET', resource(collection));
      if (!payload || !Array.isArray(payload.items)) throw new ApiError('server', `GET ${resource(collection)} did not return { items: [] }.`);
      return payload.items;
    },
    get: <C extends Collection>(collection: C, id: string) => request<EntityOf<C>>('GET', resource(collection, id)),
    put: <C extends Collection>(collection: C, record: EntityOf<C> & { id: string }, writeOptions?: WriteOptions) =>
      request<EntityOf<C>>('PUT', resource(collection, record.id), { body: record, headers: precondition(writeOptions) }),
    remove: (collection: Collection, id: string, writeOptions?: WriteOptions) =>
      request<void>('DELETE', resource(collection, id), { headers: precondition(writeOptions), expect: 'none' }),
    getRolePermissions: () => request<RolePermissionOverrides>('GET', '/role-permissions'),
    saveRolePermissions: (role: UserRole, permissions: Permission[] | null) =>
      request<void>('PUT', `/role-permissions/${encodeURIComponent(role)}`, { body: { permissions }, expect: 'none' }),
    uploadDocumentFile: (id: string, file: Blob) =>
      request<void>('PUT', `${resource('supportingDocuments', id)}/file`, { raw: file, expect: 'none' }),
    downloadDocumentFile: (id: string) =>
      request<Blob | undefined>('GET', `${resource('supportingDocuments', id)}/file`, { expect: 'blob', notFoundIsUndefined: true }),
    resetDemo: () => request<void>('POST', '/demo/reset', { expect: 'none' }),
    trackEvent: (event: ClientEventName, props: EventProps) => request<void>('POST', '/events', { body: { event, props }, expect: 'none' }),
    getImpact: (scope?: string) => request<ImpactResponse>('GET', `/impact${scope ? `?scope=${encodeURIComponent(scope)}` : ''}`),
    saveKpiBaseline: (kpiKey: KpiKey, baseline: KpiBaselineInput) => request<void>('PUT', `/impact/baselines/${encodeURIComponent(kpiKey)}`, { body: baseline, expect: 'none' }),
  };
}
