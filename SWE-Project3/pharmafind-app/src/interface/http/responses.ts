import { AppError, type ErrorCode } from '@/shared/errors';

/**
 * Standard JSON responses and error mapping (plan T033). Every response carries X-Request-Id. A resource
 * that does not exist and one that belongs to another pharmacy produce the identical 404 body (FR-025).
 */
const STATUS: Record<ErrorCode, number> = {
  validation: 422,
  unauthenticated: 401,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  rate_limited: 429,
  email_taken: 409,
  bad_code: 400,
  email_not_sent: 502,
  unsupported_media: 415,
  no_pharmacy: 409,
  import_failed: 500,
  catalog_unknown: 404,
  product_discontinued: 422,
  origin_required: 422,
  address_not_found: 422,
  compare_too_few: 422,
  compare_too_many: 422,
  compare_different_medicine: 422,
  compare_duplicate: 422,
  compare_item_unavailable: 422,
  pharmacy_unavailable: 404,
  internal: 500,
};

export function jsonResponse(body: unknown, requestId: string, init: { status?: number; headers?: Record<string, string> } = {}): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status: init.status ?? 200,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Request-Id': requestId, ...(init.headers ?? {}) },
  });
}

export function emptyResponse(requestId: string, status = 204, headers: Record<string, string> = {}): Response {
  return new Response(null, { status, headers: { 'X-Request-Id': requestId, 'Cache-Control': 'no-store', ...headers } });
}

export function errorResponse(err: AppError, requestId: string): Response {
  const headers: Record<string, string> = {};
  if (err.retryAfterSeconds) headers['Retry-After'] = String(err.retryAfterSeconds);
  const error: { code: string; message: string; fields?: Record<string, string> } = { code: err.code, message: err.message };
  if (err.fields && Object.keys(err.fields).length > 0) error.fields = err.fields;
  return jsonResponse({ error }, requestId, { status: STATUS[err.code], headers });
}

export function statusOf(code: ErrorCode): number {
  return STATUS[code];
}
