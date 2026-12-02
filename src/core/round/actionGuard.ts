// Duplicate-action and retry protection for requests that move money; retries reuse one request id so an
// idempotent backend applies a bet once (see docs/09).

export const newRequestId = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;

export type RetryPolicy = {
  /** Total attempts including the first. Default 3. */
  attempts?: number;
  /** `retry` is 1-based. Default 300 ms, doubling. */
  delayMs?: (retry: number) => number;
  /** Default: none, so the caller must opt in. */
  shouldRetry?: (error: unknown) => boolean;
  sleep?: (ms: number) => Promise<void>;
};

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** A fresh id per retry could place the same bet twice, so the id is created once, outside the loop. */
export async function retryWithSameKey<T>(
  send: (requestId: string) => Promise<T>,
  { attempts = 3, delayMs = (n) => 300 * 2 ** (n - 1), shouldRetry = () => false, sleep = wait }: RetryPolicy = {},
  requestId: string = newRequestId(),
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await send(requestId);
    } catch (error) {
      if (attempt >= attempts || !shouldRetry(error)) throw error;
      await sleep(delayMs(attempt));
    }
  }
}

export type ActionGuard = {
  /** A second call while `name` is in flight (double click) returns the same promise. */
  run<T>(name: string, action: (requestId: string) => Promise<T>): Promise<T>;
  pending(name: string): boolean;
};

export function createActionGuard(makeId: () => string = newRequestId): ActionGuard {
  const inFlight = new Map<string, Promise<unknown>>();
  return {
    run<T>(name: string, action: (requestId: string) => Promise<T>): Promise<T> {
      const running = inFlight.get(name);
      if (running) return running as Promise<T>;
      const promise = action(makeId()).finally(() => inFlight.delete(name));
      inFlight.set(name, promise);
      return promise;
    },
    pending: (name) => inFlight.has(name),
  };
}
