import { randomUUID } from 'node:crypto';
import { API_VERSION, ApiError, CSRF_HEADER, CSRF_HEADER_VALUE, type ApiErrorBody } from '../../src/shared/api/contract';
import { config } from './config';
import type { DatabaseHandle } from './db/client';
import { errorResponse } from './errors';
import { ApiReply, ApiRequest, type Route } from './http';
import { createMailer, type Mailer } from './mailer';
import { checkRateLimit } from './rate-limit';
import { writeKpiSnapshots } from './impact';
import { sendDueReminders } from './reminders';
import { authRoutes } from './routes/auth';
import { demoRoutes } from './routes/demo';
import { documentRoutes } from './routes/documents';
import { impactRoutes } from './routes/impact';
import { resourceRoutes } from './routes/resources';
import { settingsRoutes } from './routes/settings';
import { createFileStorage, type FileStorage } from './storage';

export interface ApiOptions { mailer?: Mailer; files?: FileStorage }
export type Api = (request: Request) => Promise<Response>;

/** A JSON API: no page content, so the strictest content policy; never framed. */
const SECURITY_HEADERS: Record<string, string> = {
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  'Cross-Origin-Resource-Policy': 'same-site',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
};

const PREFIX = `/api/${API_VERSION}`;
/** Scheduled jobs: daily reminder emails, and the nightly impact-metric snapshots. */
const CRON_JOBS = new Set(['/api/cron/reminders', '/api/cron/kpi-snapshots']);

/**
 * The whole API as one function from Request to Response. app/api/[...path]/route.ts serves it through Next.js;
 * the tests call it directly. Static paths are listed before `/:resource` so they win.
 */
export function createApi(database: DatabaseHandle, options: ApiOptions = {}): Api {
  const db = database.db;
  const mailer = options.mailer ?? createMailer();
  const files = options.files ?? createFileStorage(db);
  const routes: Array<Route & { segments: string[] }> = [
    ...authRoutes(db, mailer), ...settingsRoutes(db), ...demoRoutes(db), ...documentRoutes(db, files), ...impactRoutes(db), ...resourceRoutes(db, mailer, files),
  ].map((route) => ({ ...route, segments: route.path.split('/').filter(Boolean) }));

  const match = (method: string, path: string) => {
    const parts = path.split('/').filter(Boolean);
    for (const route of routes) {
      if (route.method !== method || route.segments.length !== parts.length) continue;
      const params: Record<string, string> = {};
      const matched = route.segments.every((segment, index) => {
        if (!segment.startsWith(':')) return segment === parts[index];
        try { params[segment.slice(1)] = decodeURIComponent(parts[index]); return true; } catch { return false; }
      });
      if (matched) return { route, params };
    }
    return null;
  };

  return async (raw) => {
    const incoming = raw.headers.get('x-request-id');
    const id = incoming && /^[A-Za-z0-9-]{8,64}$/.test(incoming) ? incoming : randomUUID();
    const reply = new ApiReply();
    let body: BodyInit | null = null;
    try {
      const { pathname } = new URL(raw.url);
      if (pathname === '/api/health') {
        try {
          await database.ping();
          body = JSON.stringify({ status: 'ok', database: database.kind, apiVersion: API_VERSION });
        } catch {
          reply.status = 503;
          body = JSON.stringify({ status: 'unavailable', database: database.kind, apiVersion: API_VERSION });
        }
        reply.headers.set('Content-Type', 'application/json');
      } else if (raw.method === 'GET' && CRON_JOBS.has(pathname)) {
        // Scheduled jobs (vercel.json). Only callers with the cron secret; `?today=` is for testing outside production.
        if (!config.cronSecret || raw.headers.get('authorization') !== `Bearer ${config.cronSecret}`) throw new ApiError('forbidden', 'This job can only be run by the scheduler.', { status: 403 });
        const asked = new URL(raw.url).searchParams.get('today');
        const today = !config.production && asked && /^\d{4}-\d{2}-\d{2}$/.test(asked) ? asked : new Date().toISOString().slice(0, 10);
        const result = pathname === '/api/cron/reminders' ? await sendDueReminders(db, mailer, today) : await writeKpiSnapshots(db, today);
        body = JSON.stringify({ today, ...result });
        reply.headers.set('Content-Type', 'application/json');
      } else {
        const found = pathname.startsWith(`${PREFIX}/`) ? match(raw.method, pathname.slice(PREFIX.length)) : null;
        if (!found) throw new ApiError('not-found', `${raw.method} ${pathname} does not exist.`, { status: 404 });
        // CSRF: every state-changing request must carry a custom header. Browsers do not let other sites add it.
        if (raw.method !== 'GET' && raw.headers.get(CSRF_HEADER) !== CSRF_HEADER_VALUE) {
          throw new ApiError('forbidden', `Missing the ${CSRF_HEADER} header.`, { status: 403 });
        }
        const request = new ApiRequest(raw, found.params, id);
        if (found.route.rateLimit) await checkRateLimit(db, found.route.rateLimit.name, request.ip, found.route.rateLimit.max);
        const result = await found.route.handler(request, reply);
        if (Buffer.isBuffer(result)) body = new Uint8Array(result);
        else if (result !== undefined) { body = JSON.stringify(result); reply.headers.set('Content-Type', 'application/json; charset=utf-8'); }
        else if (reply.status === 200) reply.status = 204;
      }
    } catch (thrown) {
      const { status, body: error } = errorResponse(thrown, id);
      reply.status = status;
      body = JSON.stringify(error satisfies ApiErrorBody);
      reply.headers.set('Content-Type', 'application/json; charset=utf-8');
    }
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) if (!reply.headers.has(name)) reply.headers.set(name, value);
    if (config.cookieSecure) reply.headers.set('Strict-Transport-Security', 'max-age=15552000; includeSubDomains');
    // Responses are per user: never stored by a shared cache.
    if (!reply.headers.has('Cache-Control')) reply.headers.set('Cache-Control', 'no-store');
    reply.headers.set('X-Request-Id', id);
    return new Response(body, { status: reply.status, headers: reply.headers });
  };
}
