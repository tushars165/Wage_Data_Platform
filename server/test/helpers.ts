import { CSRF_HEADER, CSRF_HEADER_VALUE } from '../../src/shared/api/contract';
import { createApi } from '../src/api';
import { openDatabase } from '../src/db/client';
import { seedDatabase } from '../src/db/seed';
import type { Mail } from '../src/mailer';

export const PASSWORD = 'Demo@1234';
export const ACCOUNTS = {
  orgAdmin: 'org.admin@example.demo',
  orgSupport: 'org.support@example.demo',
  partnerAdmin: 'partner.admin@example.demo',
  supplierAdmin: 'supplier.admin@example.demo',
  supplierUser: 'supplier.user@example.demo',
} as const;

export interface TestResponse {
  statusCode: number;
  headers: Record<string, string>;
  /** Every Set-Cookie header. */
  cookies: string[];
  body: string;
  rawPayload: Buffer;
  json(): any; // eslint-disable-line @typescript-eslint/no-explicit-any -- tests read whatever the route returned
}

/** A seeded API on an in-memory database, with captured emails. Requests go straight to the API function. */
export async function startApp() {
  const database = await openDatabase();
  await database.migrate();
  await seedDatabase(database.db);
  const mails: Mail[] = [];
  const api = createApi(database, { mailer: { async send(mail: Mail) { mails.push(mail); } } });

  type Call = { method?: 'GET' | 'PUT' | 'POST' | 'DELETE'; url: string; cookie?: string; body?: unknown; headers?: Record<string, string>; raw?: Buffer; csrf?: boolean; remoteAddress?: string };
  const call = async (options: Call): Promise<TestResponse> => {
    const method = options.method ?? 'GET';
    const headers: Record<string, string> = {
      'x-forwarded-for': options.remoteAddress ?? '127.0.0.1',
      ...(method !== 'GET' && options.csrf !== false ? { [CSRF_HEADER]: CSRF_HEADER_VALUE } : {}),
      ...(options.cookie ? { cookie: options.cookie } : {}),
      ...(options.body !== undefined && !options.raw ? { 'content-type': 'application/json' } : {}),
      ...options.headers,
    };
    const body = options.raw ? new Uint8Array(options.raw) : options.body === undefined ? undefined : JSON.stringify(options.body);
    const response = await api(new Request(`http://localhost${options.url}`, { method, headers, body }));
    const rawPayload = Buffer.from(await response.arrayBuffer());
    const text = rawPayload.toString('utf8');
    return {
      statusCode: response.status,
      headers: Object.fromEntries(response.headers.entries()),
      cookies: response.headers.getSetCookie(),
      body: text,
      rawPayload,
      json: () => JSON.parse(text),
    };
  };

  /** Signs in and returns the session cookie header. */
  async function login(email: string, password = PASSWORD): Promise<string> {
    // Each sign-in from its own address, so the per-client sign-in limit does not trip over the tests themselves.
    const response = await call({ method: 'POST', url: '/api/v1/auth/login', body: { email, password }, remoteAddress: `10.1.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` });
    if (response.statusCode !== 200) throw new Error(`login ${email} failed: ${response.statusCode} ${response.body}`);
    return (response.cookies[0] ?? '').split(';')[0];
  }

  const list = async (cookie: string, resource: string) => (await call({ url: `/api/v1/${resource}`, cookie })).json().items as Array<Record<string, unknown> & { id: string }>;

  return { api, database, mails, call, login, list, close: () => database.close() };
}
