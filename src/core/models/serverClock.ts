// Server time estimate for display-only countdowns; the server enforces every deadline and rejects late actions.
// Uses the recent sample with the lowest round trip (error at most rtt / 2) on a monotonic clock.

export type ClockSample = {
  /** Server ms, in whatever epoch the server uses for its deadlines. */
  serverTime: number;
  /** Client monotonic ms. */
  requestedAt: number;
  /** Client monotonic ms. */
  receivedAt: number;
};

export type ServerClock = {
  observe(sample: ClockSample): void;
  /** For a response whose request time is unknown, such as the boot's init. */
  observeApprox(serverTime: number): void;
  /** Equals the client clock before any sample. */
  now(): number;
  /** Negative once passed. Display only. */
  remainingMs(serverDeadline: number): number;
  /** Server minus client, in ms. */
  readonly offsetMs: number;
  readonly rttMs: number | null;
  readonly samples: number;
};

/** Unaffected by the user changing the system clock. */
export const monotonicNow = (): number => performance.timeOrigin + performance.now();

type Options = {
  /** For tests. */
  clientNow?: () => number;
  /** Recent samples kept. Default 8. */
  window?: number;
};

export function createServerClock({ clientNow = monotonicNow, window = 8 }: Options = {}): ServerClock {
  const recent: Array<{ offset: number; rtt: number }> = [];

  // lowest round trip wins; on a tie the most recent sample, so a drifting clock is followed
  const best = () => recent.reduce((a, b) => (b.rtt <= a.rtt ? b : a));

  const clock: ServerClock = {
    observe({ serverTime, requestedAt, receivedAt }) {
      const rtt = receivedAt - requestedAt;
      if (!Number.isFinite(serverTime) || !Number.isFinite(rtt) || rtt < 0) return;
      // the server stamped its time about half way through the round trip
      recent.push({ offset: serverTime - (requestedAt + rtt / 2), rtt });
      if (recent.length > window) recent.shift();
    },
    observeApprox(serverTime) {
      const at = clientNow();
      // only used until a measured sample exists (its rtt is treated as large)
      if (!recent.length) this.observe({ serverTime, requestedAt: at - 1000, receivedAt: at });
    },
    now: () => clientNow() + (recent.length ? best().offset : 0),
    remainingMs: (deadline) => deadline - clock.now(),
    get offsetMs() {
      return recent.length ? best().offset : 0;
    },
    get rttMs() {
      return recent.length ? best().rtt : null;
    },
    get samples() {
      return recent.length;
    },
  };
  return clock;
}

/** Runs a request and feeds its response's server time to the clock. */
export async function timed<T>(
  clock: ServerClock,
  call: () => Promise<T>,
  serverTimeOf: (response: T) => number | undefined,
  clientNow: () => number = monotonicNow,
): Promise<T> {
  const requestedAt = clientNow();
  const response = await call();
  const serverTime = serverTimeOf(response);
  if (serverTime !== undefined) clock.observe({ serverTime, requestedAt, receivedAt: clientNow() });
  return response;
}
