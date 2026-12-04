// Transport boundary. A game's real adapter calls `transport.send`; request encoding, auth, response decoding and
// error mapping are configuration of the HTTP transport, so the wire format stays a backend decision.
// PRODUCTION PENDING (docs/09): endpoints, the idempotency header, auth wiring and the error table are unconfirmed.
import { ApiError } from '../services/apiError.ts';
import { TransportError } from './errors.ts';

export type ApiRequest = {
  /** Operation name such as `placeBet`. The encoder decides how it becomes a URL. */
  op: string;
  /** A backend path may differ from the operation name. */
  endpoint?: string;
  method?: 'GET' | 'POST' | 'PUT';
  payload?: unknown;
  /** One id per action, repeated on every retry of it. */
  requestId?: string;
  /** Overrides the transport default for this call. */
  timeoutMs?: number;
  /** Cancels the call: it rejects with ABORTED. */
  signal?: AbortSignal;
};

export interface ApiTransport {
  send<T = unknown>(request: ApiRequest): Promise<T>;
}

export type HttpRequestParts = { url: string; method: string; headers: Record<string, string>; body?: string };
export type HttpFailure = { status: number; body: unknown; op: string };
type HeaderMap = Record<string, string>;

export type HttpTransportConfig = {
  baseUrl: string;
  /** Injectable for tests and for hosts with their own fetch. Defaults to the global one. */
  fetch?: typeof fetch;
  /** Whole-call deadline including reading the body. Default 10 s (the boot allows 15 s for init). */
  timeoutMs?: number;
  /** Default 'omit': cookies are sent only when the adapter asks for them. */
  credentials?: RequestCredentials;
  /** Called per request, so a rotated token is picked up. Its output is never logged or put in an error. */
  authHeaders?: () => HeaderMap | Promise<HeaderMap>;
  /** Replaces the default (POST `<baseUrl>/<op>`, JSON body, `x-request-id`). Receives the default as `base`. */
  encode?: (request: ApiRequest, base: HttpRequestParts) => HttpRequestParts;
  /** Replaces the default JSON parse. Also used to unwrap a response envelope. */
  decode?: (response: Response, request: ApiRequest) => Promise<unknown>;
  /** Maps a non-2xx answer to the game's error. Return nothing to use the default mapping. */
  mapError?: (failure: HttpFailure) => ApiError | null | undefined;
};

const DEFAULT_TIMEOUT_MS = 10_000;

const defaultEncode = (baseUrl: string, request: ApiRequest): HttpRequestParts => ({
  url:
    request.endpoint && /^https?:\/\//.test(request.endpoint)
      ? request.endpoint
      : `${baseUrl.replace(/\/+$/, '')}/${request.endpoint?.replace(/^\/+/, '') ?? encodeURIComponent(request.op)}`,
  method: request.method ?? 'POST',
  headers: {
    'content-type': 'application/json',
    ...(request.requestId ? { 'x-request-id': request.requestId } : {}),
  },
  body: request.method === 'GET' || request.payload === undefined ? undefined : JSON.stringify(request.payload),
});

const defaultDecode = async (response: Response): Promise<unknown> => {
  const text = await response.text();
  return text === '' ? undefined : JSON.parse(text);
};

/** A string `code` (or `error.code`) in the body is the game's error; otherwise the status decides. */
const defaultMapError = ({ status, body }: HttpFailure): ApiError => {
  const record = (typeof body === 'object' && body !== null ? body : {}) as {
    code?: unknown;
    error?: { code?: unknown };
  };
  const code = typeof record.code === 'string' ? record.code : record.error?.code;
  if (typeof code === 'string' && code) return new ApiError(code);
  return status >= 500
    ? new TransportError('SERVER_ERROR', { status })
    : new TransportError('BAD_RESPONSE', { status, retryable: false });
};

export function createHttpTransport(config: HttpTransportConfig): ApiTransport {
  const { baseUrl, credentials = 'omit', timeoutMs = DEFAULT_TIMEOUT_MS } = config;
  const decode = config.decode ?? defaultDecode;

  return {
    async send<T>(request: ApiRequest): Promise<T> {
      const doFetch = config.fetch ?? fetch;
      if (request.signal?.aborted) throw new TransportError('ABORTED');

      const controller = new AbortController();
      let reason: 'timeout' | 'caller' | null = null;
      const abort = (why: 'timeout' | 'caller') => {
        reason ??= why;
        controller.abort();
      };
      const onCallerAbort = () => abort('caller');
      request.signal?.addEventListener('abort', onCallerAbort, { once: true });
      const timer = setTimeout(() => abort('timeout'), request.timeoutMs ?? timeoutMs);
      const interrupted = () =>
        reason === 'timeout'
          ? new TransportError('TIMEOUT')
          : reason === 'caller'
            ? new TransportError('ABORTED')
            : null;

      try {
        const base = defaultEncode(baseUrl, request);
        const parts = config.encode ? config.encode(request, base) : base;
        let auth: HeaderMap = {};
        if (config.authHeaders) {
          try {
            auth = await config.authHeaders();
          } catch {
            throw interrupted() ?? new ApiError('SESSION_INVALID'); // no usable credential: the session cannot continue
          }
        }
        let response: Response;
        try {
          response = await doFetch(parts.url, {
            method: parts.method,
            headers: { ...parts.headers, ...auth },
            body: parts.body,
            credentials,
            signal: controller.signal,
          });
        } catch {
          throw interrupted() ?? new TransportError('NETWORK');
        }

        if (!response.ok) {
          let body: unknown;
          try {
            body = await decode(response, request);
          } catch {
            body = undefined;
          }
          throw (
            interrupted() ??
            config.mapError?.({ status: response.status, body, op: request.op }) ??
            defaultMapError({ status: response.status, body, op: request.op })
          );
        }
        try {
          return (await decode(response, request)) as T;
        } catch (error) {
          throw (
            interrupted() ??
            (error instanceof ApiError
              ? error
              : new TransportError('BAD_RESPONSE', { status: response.status, retryable: false }))
          );
        }
      } finally {
        clearTimeout(timer);
        request.signal?.removeEventListener('abort', onCallerAbort);
      }
    },
  };
}
