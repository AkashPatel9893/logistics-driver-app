/** 401 codes for a wrong, expired or overused one-time code. */
const OTP_CODES = new Set(['OTP_INVALID', 'OTP_EXPIRED', 'OTP_ATTEMPTS_EXCEEDED']);

export type ApiErrorKind = 'http' | 'network' | 'timeout' | 'canceled' | 'unknown';

/** Normalized error for every failed API call. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly kind: ApiErrorKind,
    readonly status: number | null = null,
    /** Machine-readable code from the backend, e.g. "INVALID_COUPON". */
    readonly code: string | null = null,
    /** The backend's `details` object, e.g. `{reasons: [...]}` for DRIVER_NOT_ELIGIBLE. */
    readonly details: Record<string, unknown> | null = null,
  ) {
    super(message);
    this.name = 'ApiError';
  }

  /**
   * The session is not valid. A wrong or expired code (e.g. the vehicle owner's OTP) is also a 401
   * but is not about the session, so it must not refresh the token or log the user out.
   */
  get isUnauthorized() {
    return this.status === 401 && !OTP_CODES.has(this.code ?? '');
  }
}

const FALLBACK_MESSAGE = 'Something went wrong. Please try again.';
const SERVER_FAULT_MESSAGE = 'Our server is having trouble. Please try again in a minute.';
/** 5xx codes whose backend message is driver-actionable (e.g. Easebuzz checkout pending/busy). */
const PRESERVE_5XX_MESSAGE_CODES = new Set([
  'PAYMENT_START_PENDING',
  'PAYMENT_PROVIDER_UNAVAILABLE',
  'PAYMENT_STATUS_UNCONFIRMED',
]);

/** Extracts readable validation messages from FastAPI / Pydantic error envelopes. */
function extractValidationMessage(payload: any): string | null {
  const detail = payload?.detail;
  if (typeof detail === 'string' && detail.trim()) return detail;
  if (Array.isArray(detail) && detail.length > 0) {
    return detail.map((d: any) => d?.msg || JSON.stringify(d)).join(', ');
  }
  const nestedErrors = payload?.details?.errors;
  if (Array.isArray(nestedErrors) && nestedErrors.length > 0) {
    const messages = nestedErrors
      .map((entry: any) => {
        if (typeof entry === 'string') return entry;
        const msg = typeof entry?.msg === 'string' ? entry.msg : entry?.message;
        if (!msg) return null;
        const loc = Array.isArray(entry?.loc)
          ? entry.loc.filter((part: unknown) => part !== 'body' && part !== 'query').join('.')
          : '';
        return loc ? `${loc}: ${msg}` : msg;
      })
      .filter((m: string | null): m is string => Boolean(m));
    if (messages.length > 0) return messages.join('. ');
  }
  return null;
}

/** ApiError for an HTTP error response, from the backend's error envelope. */
export function httpError(status: number, payload: any): ApiError {
  const detailMsg = extractValidationMessage(payload);
  const code = payload?.error ?? payload?.code ?? null;
  const preserveMessage = typeof code === 'string' && PRESERVE_5XX_MESSAGE_CODES.has(code);
  // A server fault's own text ("Internal server error") means nothing to a driver,
  // except for specific 503 payment-provider states where the backend message is actionable.
  const serverFault = status >= 500 && !preserveMessage;
  return new ApiError(
    serverFault ? SERVER_FAULT_MESSAGE : (detailMsg ?? payload?.message ?? FALLBACK_MESSAGE),
    'http',
    status,
    code,
    payload?.details && typeof payload.details === 'object' ? payload.details : null,
  );
}

const TIMEOUT_MESSAGE = 'The request timed out. Check your connection.';

function errorName(error: unknown): string {
  return error && typeof error === 'object' && 'name' in error ? String(error.name) : '';
}

/** Any thrown value (fetch failure, abort, timeout, ApiError) as an ApiError. */
export function toApiError(error: unknown, signal?: AbortSignal): ApiError {
  if (error instanceof ApiError) return error;
  const reason = signal?.aborted ? signal.reason : error;
  const name = errorName(reason);
  const message = reason instanceof Error ? reason.message : '';
  if (name === 'TimeoutError' || /timeout|timed out/i.test(message)) {
    return new ApiError(TIMEOUT_MESSAGE, 'timeout');
  }
  if (signal?.aborted || name === 'AbortError' || /abort|cancel/i.test(message)) {
    return new ApiError('Request canceled', 'canceled');
  }
  if (error instanceof Error) return new ApiError('No internet connection.', 'network');
  return new ApiError(FALLBACK_MESSAGE, 'unknown');
}

/** User-facing message for any error thrown by a query or mutation. */
export function getErrorMessage(error: unknown): string {
  return toApiError(error).message;
}
