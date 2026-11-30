import type { z } from 'zod';
import { describeIssues } from '../../src/shared/schemas/entities';
import { ApiError } from './errors';

/** Largest JSON body the API accepts. Document files have their own limit (MAX_DOCUMENT_BYTES). */
export const JSON_BODY_LIMIT = 1024 * 1024;

export interface CookieOptions { httpOnly?: boolean; secure?: boolean; sameSite?: 'lax' | 'strict'; path?: string; expires?: Date }

/** The incoming request, with the route's path parameters. */
export class ApiRequest {
  readonly url: URL;
  constructor(readonly raw: Request, readonly params: Record<string, string>, readonly id: string) {
    this.url = new URL(raw.url);
  }

  get method(): string { return this.raw.method; }
  header(name: string): string | null { return this.raw.headers.get(name); }
  query(name: string): string | null { return this.url.searchParams.get(name); }

  /** The client's address: the first X-Forwarded-For entry, which Vercel sets. */
  get ip(): string {
    return this.header('x-forwarded-for')?.split(',')[0]?.trim() || this.header('x-real-ip') || '127.0.0.1';
  }

  cookie(name: string): string | undefined {
    for (const part of (this.header('cookie') ?? '').split(';')) {
      const index = part.indexOf('=');
      if (index > 0 && part.slice(0, index).trim() === name) {
        try { return decodeURIComponent(part.slice(index + 1).trim()); } catch { return undefined; }
      }
    }
    return undefined;
  }

  /** The raw body, refused with 413 when larger than `limit`. */
  async bytes(limit: number): Promise<Buffer> {
    if (Number(this.header('content-length') ?? 0) > limit) throw new ApiError('validation', 'The request is too large.', { status: 413 });
    const body = Buffer.from(await this.raw.arrayBuffer());
    if (body.length > limit) throw new ApiError('validation', 'The request is too large.', { status: 413 });
    return body;
  }

  /** The JSON body (undefined when empty). With a schema, a body that does not match is a 400 `validation`. */
  async json<T = unknown>(schema?: z.ZodType<T>): Promise<T> {
    const text = (await this.bytes(JSON_BODY_LIMIT)).toString('utf8');
    let value: unknown;
    try { value = text ? JSON.parse(text) : undefined; } catch { throw new ApiError('validation', 'The request body is not valid JSON.', { status: 400 }); }
    if (!schema) return value as T;
    const parsed = schema.safeParse(value);
    if (!parsed.success) throw new ApiError('validation', 'The request is not valid.', { status: 400, details: { issues: describeIssues(parsed.error) } });
    return parsed.data;
  }
}

/** What the handler wants to send besides its return value: status, headers and cookies. */
export class ApiReply {
  status = 200;
  readonly headers = new Headers();

  setCookie(name: string, value: string, options: CookieOptions = {}): void {
    const parts = [`${name}=${encodeURIComponent(value)}`, `Path=${options.path ?? '/'}`];
    if (options.expires) parts.push(`Expires=${options.expires.toUTCString()}`);
    if (options.httpOnly) parts.push('HttpOnly');
    if (options.secure) parts.push('Secure');
    if (options.sameSite) parts.push(`SameSite=${options.sameSite === 'lax' ? 'Lax' : 'Strict'}`);
    this.headers.append('Set-Cookie', parts.join('; '));
  }

  clearCookie(name: string, options: CookieOptions = {}): void {
    this.setCookie(name, '', { ...options, expires: new Date(0) });
  }
}

/**
 * A route handler. Return a value to send it as JSON, `undefined` for an empty response (204 unless the reply's
 * status says otherwise), or a Buffer for raw bytes (set Content-Type on the reply).
 */
export type Handler = (request: ApiRequest, reply: ApiReply) => Promise<unknown>;

export interface Route {
  method: 'GET' | 'PUT' | 'POST' | 'DELETE';
  /** Relative to /api/v1, with `:name` for a path parameter. */
  path: string;
  /** Requests allowed per client address per minute, counted in the database. */
  rateLimit?: { name: string; max: number };
  handler: Handler;
}
