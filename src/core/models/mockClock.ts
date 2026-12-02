// MOCK ONLY: a deliberately skewed server clock, so clock sync is exercised in mock mode as against a real backend.

export type MockServerClock = {
  /** Ms. */
  now(): number;
  readonly skewMs: number;
};

type Options = {
  /** Negative means behind the client. Default 7300 ms. */
  skewMs?: number;
  /** Default Date.now; tests inject a fake. */
  base?: () => number;
};

export function createMockServerClock({ skewMs = 7300, base = Date.now }: Options = {}): MockServerClock {
  return { now: () => base() + skewMs, skewMs };
}
