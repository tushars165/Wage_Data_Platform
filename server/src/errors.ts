import { ApiError, type ApiErrorBody, type ApiErrorCode } from '../../src/shared/api/contract';

export { ApiError };

const STATUS: Record<ApiErrorCode, number> = {
  'invalid-credentials': 401, unauthorized: 401, forbidden: 403, 'not-found': 404, conflict: 409,
  validation: 400, 'rate-limited': 429, server: 500, network: 503, timeout: 504,
};

/**
 * PostgreSQL constraint and data errors (SQLSTATE codes) -> contract errors. Works for node-postgres and PGlite,
 * whether or not Drizzle wrapped the error. The SQL text and parameters are never sent to the client.
 */
export function fromDatabaseError(error: unknown): ApiError | null {
  const candidates = [error, (error as { cause?: unknown } | null)?.cause];
  const pgError = candidates.find((candidate): candidate is { code: string; detail?: string; constraint?: string } =>
    typeof candidate === 'object' && candidate !== null && typeof (candidate as { code?: unknown }).code === 'string' && /^[0-9A-Z]{5}$/.test((candidate as { code: string }).code));
  if (!pgError) return null;
  const details = { sqlState: pgError.code, ...(pgError.detail ? { detail: pgError.detail } : {}), ...(pgError.constraint ? { constraint: pgError.constraint } : {}) };
  switch (pgError.code) {
    case '23505': return new ApiError('conflict', 'A record with the same unique value already exists.', { status: 409, details });
    case '23503': return new ApiError('conflict', 'This change would break a link between records (it refers to, or is referred to by, another record).', { status: 409, details });
    case '23502': return new ApiError('validation', 'A required field is missing.', { status: 400, details });
    case '23514': return new ApiError('validation', 'A field has a value that is not allowed.', { status: 400, details });
    default:
      if (pgError.code.startsWith('22')) return new ApiError('validation', 'A field has the wrong type or format.', { status: 400, details });
      return null;
  }
}

/** Every error leaves the server as the contract's ApiErrorBody. Unexpected errors are logged and sent as `server`. */
export function errorResponse(thrown: unknown, requestId: string): { status: number; body: ApiErrorBody } {
  const error = fromDatabaseError(thrown) ?? thrown;
  if (error instanceof ApiError) {
    return { status: error.status || STATUS[error.code], body: { code: error.code, message: error.message, ...(error.details === undefined ? {} : { details: error.details }) } };
  }
  console.error(JSON.stringify({ msg: 'Request failed', requestId, error: error instanceof Error ? { message: error.message, stack: error.stack } : String(error) }));
  return { status: 500, body: { code: 'server', message: 'Something went wrong on the server.' } };
}
