// Self-check: node --experimental-strip-types --no-warnings tests/checks/core/api/liveFeed.check.ts
// A live round's updates arrive by polling or by push through one interface.
import assert from 'node:assert/strict';

import type { LiveRoundApi, LiveStatus } from '../../../../src/core/api/flows.ts';
import { liveRoundSource, pollingSource, pushSource } from '../../../../src/core/api/liveFeed.ts';
import type { CoreInit } from '../../../../src/core/api/types.ts';

type Status = LiveStatus;
const status = (seq: number): Status => ({ roundId: 'r1', phase: 'running', seq, serverTime: seq, balance: 100 });

// fake timers: tick() fires every active interval once
function fakeTimers() {
  const active = new Map<number, () => void>();
  let next = 1;
  return {
    timers: {
      setInterval: (fn: () => void) => (active.set(next, fn), next++),
      clearInterval: (handle: unknown) => void active.delete(handle as number),
    },
    tick: () => [...active.values()].forEach((fn) => fn()),
    active: () => active.size,
  };
}
const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

// polling: one request per tick for the round, results delivered, errors reported, nothing after stop
{
  const clock = fakeTimers();
  const asked: string[] = [];
  let seq = 0;
  let failNext = false;
  const source = pollingSource(
    async (roundId) => {
      asked.push(roundId);
      if (failNext) throw new Error('offline');
      return status(++seq);
    },
    100,
    clock.timers,
  );
  const got: number[] = [];
  const errors: unknown[] = [];
  const stop = source.start(
    'r1',
    (s) => got.push(s.seq),
    (e) => errors.push(e),
  );
  assert.equal(clock.active(), 1);
  assert.deepEqual(asked, [], 'the first request waits for the first tick, as setInterval does today');
  clock.tick();
  clock.tick(); // overlapping requests are allowed, ordering is the apply path's job
  await flush();
  assert.deepEqual(asked, ['r1', 'r1']);
  assert.deepEqual(got, [1, 2]);
  failNext = true;
  clock.tick();
  await flush();
  assert.equal(errors.length, 1);
  failNext = false;
  clock.tick(); // in flight when stopped
  stop();
  await flush();
  assert.deepEqual(got, [1, 2], 'an answer that arrives after stop is dropped');
  assert.equal(clock.active(), 0, 'the interval is cleared');
}

// push: updates delivered, unsubscribed on stop, nothing after stop
{
  const listeners = new Map<string, (s: Status) => void>();
  let unsubscribed = 0;
  const source = pushSource<Status>((roundId, onUpdate) => {
    listeners.set(roundId, onUpdate);
    return () => void unsubscribed++;
  });
  const got: number[] = [];
  const stop = source.start(
    'r9',
    (s) => got.push(s.seq),
    () => {},
  );
  listeners.get('r9')!(status(1));
  listeners.get('r9')!(status(2));
  assert.deepEqual(got, [1, 2]);
  stop();
  listeners.get('r9')!(status(3));
  assert.deepEqual(got, [1, 2], 'a late push after stop is dropped');
  assert.equal(unsubscribed, 1);
}

// liveRoundSource: push when the api offers subscribe, otherwise polling the api's status
{
  const base: Omit<LiveRoundApi<CoreInit, Status, unknown>, 'subscribe'> = {
    init: async () => ({ balance: 0, currency: 'GBP', stakes: [] }),
    status: async (roundId) => ({ ...status(7), roundId }),
    next: async () => ({}),
  };
  const clock = fakeTimers();
  const polled: number[] = [];
  // polling api: the source asks `status`; the real timers are replaced by wrapping through pollingSource directly
  const poll = pollingSource((id) => base.status(id), 50, clock.timers);
  poll.start(
    'r1',
    (s) => polled.push(s.seq),
    () => {},
  );
  clock.tick();
  await flush();
  assert.deepEqual(polled, [7]);
  const viaApi = liveRoundSource(base as LiveRoundApi<CoreInit, Status, unknown>, 60_000);
  const stopPoll = viaApi.start(
    'r1',
    () => {},
    () => {},
  ); // would poll; stop it at once
  stopPoll();

  let subscribed = 0;
  const pushing: LiveRoundApi<CoreInit, Status, unknown> = {
    ...base,
    subscribe: (_roundId, onUpdate) => {
      subscribed++;
      onUpdate(status(1));
      return () => {};
    },
  };
  const received: number[] = [];
  liveRoundSource(pushing, 60_000).start(
    'r1',
    (s) => received.push(s.seq),
    () => {},
  );
  assert.equal(subscribed, 1, 'a push-capable api is subscribed, not polled');
  assert.deepEqual(received, [1]);
}

console.log('liveFeed.check: ok');
