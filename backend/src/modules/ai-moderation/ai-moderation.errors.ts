/**
 * Raised by an AI provider when the failure is on the provider's side and is
 * expected to clear by itself: overload (503), rate limiting (429), gateway
 * errors and request timeouts. The moderation service retries these with a
 * capped backoff and does not count them toward MAX_AI_ATTEMPTS.
 */
export class AiProviderUnavailableError extends Error {
  public readonly httpStatus: number | null;
  public readonly retryAfterSeconds: number | null;

  constructor(
    message: string,
    options: { httpStatus?: number | null; retryAfterSeconds?: number | null } = {}
  ) {
    super(message);
    this.name = 'AiProviderUnavailableError';
    this.httpStatus = options.httpStatus ?? null;
    this.retryAfterSeconds = options.retryAfterSeconds ?? null;
  }
}

const TRANSIENT_HTTP_STATUSES = new Set([408, 429, 500, 502, 503, 504]);

export function isTransientHttpStatus(status: number): boolean {
  return TRANSIENT_HTTP_STATUSES.has(status);
}

/** Parses an HTTP Retry-After header given in seconds or as an HTTP date. */
export function parseRetryAfterSeconds(
  value: string | null,
  now: number = Date.now()
): number | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (/^\d+$/.test(trimmed)) {
    return Number(trimmed);
  }
  const date = Date.parse(trimmed);
  if (Number.isNaN(date)) return null;
  return Math.max(0, Math.ceil((date - now) / 1000));
}

/**
 * Turns a non-OK provider response into the error the service understands:
 * transient statuses become AiProviderUnavailableError, anything else a plain
 * Error that counts as a failed attempt.
 */
export async function providerHttpError(
  label: string,
  response: Response
): Promise<Error> {
  const body = await response.text().catch(() => '');
  const message = `${label} HTTP ${response.status}: ${body.slice(0, 200)}`;
  if (isTransientHttpStatus(response.status)) {
    return new AiProviderUnavailableError(message, {
      httpStatus: response.status,
      retryAfterSeconds: parseRetryAfterSeconds(response.headers.get('retry-after')),
    });
  }
  return new Error(message);
}

/** Converts an aborted request (our own timeout) into a transient error. */
export function timeoutError(
  label: string,
  timeoutMs: number,
  signal: AbortSignal,
  error: unknown
): unknown {
  if (signal.aborted) {
    return new AiProviderUnavailableError(
      `${label} request timed out after ${timeoutMs} ms`
    );
  }
  return error;
}
