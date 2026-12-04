// Typed failures. ApiError (services/apiError.ts) stays the one error class the boot and the screens already handle;
// transport failures are ApiErrors too, so startup screens and useApiMessage keep working unchanged.
import { ApiError } from '../services/apiError.ts';

export { ApiError, type SessionErrorCode } from '../services/apiError.ts';

/**
 * NETWORK: no answer. TIMEOUT: the deadline passed. ABORTED: the caller cancelled. BAD_RESPONSE: an answer the client
 * cannot use. SERVER_ERROR: the server failed (5xx) without a game error code.
 * The boot shows NETWORK and TIMEOUT as connection problems and anything else as "unable to start" (startupError.ts).
 */
export type TransportErrorCode = 'NETWORK' | 'TIMEOUT' | 'ABORTED' | 'BAD_RESPONSE' | 'SERVER_ERROR';

export class TransportError extends ApiError<TransportErrorCode> {
  /** HTTP status when the server answered. Never request headers, body or token. */
  readonly status?: number;
  /** The outcome on the server is unknown, so the same request may be repeated (with its request id). */
  readonly retryable: boolean;
  constructor(code: TransportErrorCode, options: { status?: number; retryable?: boolean } = {}) {
    super(code);
    this.name = 'TransportError';
    this.status = options.status;
    this.retryable = options.retryable ?? (code === 'NETWORK' || code === 'TIMEOUT' || code === 'SERVER_ERROR');
  }
}

/** The server may or may not have applied the request: a repeat with the same request id is safe on a deduplicating backend. */
export const isRetryable = (error: unknown): boolean => error instanceof TransportError && error.retryable;
