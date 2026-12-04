/**
 * Every error response has the same shape:
 *   { "error": { "code": "out_of_stock", "message": "…", "fields": { "phone": "…" } } }
 * `message` is safe to show to customers; `fields` maps form fields to messages.
 */
export type ErrorCode =
  | "bad_request"
  | "validation_failed"
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "conflict"
  | "rate_limited"
  | "closed"
  | "unavailable"
  | "out_of_stock"
  | "invalid_transition"
  | "not_configured"
  | "internal";

export class ApiError extends Error {
  constructor(
    readonly status: 400 | 401 | 403 | 404 | 409 | 422 | 429 | 500 | 503,
    readonly code: ErrorCode,
    message: string,
    readonly fields?: Record<string, string>,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function errorBody(code: ErrorCode, message: string, fields?: Record<string, string>) {
  return { error: fields ? { code, message, fields } : { code, message } };
}
