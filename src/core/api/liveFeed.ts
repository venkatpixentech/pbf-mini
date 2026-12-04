// How a live round's updates reach the screen: polled or pushed, through one interface. The screen applies every
// update the same way (ordering and balance checks stay in the apply path), so switching transport changes nothing there.
import type { LiveRoundApi, LiveStatus } from './flows.ts';
import type { CoreInit } from './types.ts';

export type LiveRoundSource<TStatus> = {
  /** Starts feeding `roundId`. Returns stop; nothing is delivered after it. */
  start(roundId: string, onUpdate: (status: TStatus) => void, onError: (error: unknown) => void): () => void;
};

type Timers = {
  setInterval: (fn: () => void, ms: number) => unknown;
  clearInterval: (handle: unknown) => void;
};

const realTimers: Timers = {
  setInterval: (fn, ms) => setInterval(fn, ms),
  clearInterval: (handle) => clearInterval(handle as ReturnType<typeof setInterval>),
};

/** Today's behaviour: one request every `intervalMs`, started at the first tick. Requests may overlap on a slow link. */
export function pollingSource<TStatus>(
  fetchStatus: (roundId: string) => Promise<TStatus>,
  intervalMs: number,
  timers: Timers = realTimers,
): LiveRoundSource<TStatus> {
  return {
    start(roundId, onUpdate, onError) {
      let stopped = false;
      const handle = timers.setInterval(() => {
        fetchStatus(roundId).then(
          (status) => !stopped && onUpdate(status),
          (error: unknown) => !stopped && onError(error),
        );
      }, intervalMs);
      return () => {
        stopped = true;
        timers.clearInterval(handle);
      };
    },
  };
}

/** Wraps a push subscription (a socket) so nothing is delivered after stop. */
export function pushSource<TStatus>(
  subscribe: (roundId: string, onUpdate: (status: TStatus) => void, onError: (error: unknown) => void) => () => void,
): LiveRoundSource<TStatus> {
  return {
    start(roundId, onUpdate, onError) {
      let stopped = false;
      const unsubscribe = subscribe(
        roundId,
        (status) => !stopped && onUpdate(status),
        (error) => !stopped && onError(error),
      );
      return () => {
        stopped = true;
        unsubscribe();
      };
    },
  };
}

/** Push when the backend offers it, otherwise polling. */
export function liveRoundSource<TStatus extends LiveStatus>(
  api: LiveRoundApi<CoreInit, TStatus, unknown>,
  pollMs: number,
): LiveRoundSource<TStatus> {
  return api.subscribe
    ? pushSource((roundId, onUpdate, onError) => api.subscribe!(roundId, onUpdate, onError))
    : pollingSource((roundId) => api.status(roundId), pollMs);
}
