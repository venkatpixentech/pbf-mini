// Self-check: node --experimental-strip-types --no-warnings tests/checks/core/api/actions.check.ts
// Duplicate taps, retries with one request id, scoped keys, and replays after a lost response on all three mock backends.
import assert from 'node:assert/strict';

import { actionKey, createActionRunner } from '../../../../src/core/api/actions.ts';
import { ApiError, TransportError } from '../../../../src/core/api/errors.ts';
import { loseResponses } from '../../../../src/core/api/mockFaults.ts';
import type { ApiCapabilities } from '../../../../src/core/api/types.ts';
import { createMockServerClock } from '../../../../src/core/models/mockClock.ts';
import { createMockServer as createAcca } from '../../../../src/games/accacrash/api/mockServer.ts';
import { createMockServer as createHigherLower } from '../../../../src/games/higherlower/api/mockServer.ts';
import { createMockServer as createLms } from '../../../../src/games/lastmanstanding/api/mockServer.ts';

const dedupe: { capabilities: ApiCapabilities } = { capabilities: { requestDedupe: true } };
const noSleep = { sleep: async () => {}, attempts: 3 };
const lost = () => new TransportError('NETWORK');
const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
const deferred = <T>() => {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
};

// keys: distinct actions, rounds, panels and payloads never share one
assert.equal(actionKey('placeBet', 'r1', 0, 5, null), actionKey('placeBet', 'r1', 0, 5, null));
const keys = new Set([
  actionKey('placeBet', 'r1', 0, 5, null),
  actionKey('placeBet', 'r1', 1, 5, null), // other panel
  actionKey('placeBet', 'r2', 0, 5, null), // other round
  actionKey('placeBet', 'r1', 0, 10, null), // other stake
  actionKey('placeBet', 'r1', 0, 5, 2), // other auto cash-out
  actionKey('cancelBet', 'r1', 0), // other action
  actionKey('a', 'b:c'), // separators in a part cannot merge two parts
  actionKey('a:b', 'c'),
]);
assert.equal(keys.size, 8, 'every distinct action has its own key');

// duplicate taps share one request; a new tap after it settles is a new request
{
  const runner = createActionRunner(dedupe, { retry: noSleep });
  const gate = deferred<string>();
  const ids: string[] = [];
  const send = (id: string) => (ids.push(id), gate.promise);
  const a = runner.money('bet', send);
  const b = runner.money('bet', send); // double tap
  assert.equal(a, b, 'the second tap returns the same promise');
  assert.equal(runner.pending('bet'), true);
  gate.resolve('ok');
  assert.equal(await a, 'ok');
  assert.equal(ids.length, 1, 'the double tap sent one request');
  assert.equal(runner.pending('bet'), false);
  await runner.money('bet', async (id) => (ids.push(id), 'ok'));
  assert.equal(ids.length, 2);
  assert.notEqual(ids[0], ids[1], 'a later action gets a new request id');
}

// distinct keys run side by side with their own request ids (two Acca Crash panels, two rounds)
{
  const runner = createActionRunner(dedupe, { retry: noSleep });
  const gates = [deferred<string>(), deferred<string>()];
  const ids: string[] = [];
  const p0 = runner.money(actionKey('placeBet', 'r1', 0, 5, null), (id) => (ids.push(id), gates[0].promise));
  const p1 = runner.money(actionKey('placeBet', 'r1', 1, 5, null), (id) => (ids.push(id), gates[1].promise));
  assert.equal(ids.length, 2, 'panel 1 is not blocked by panel 0');
  assert.notEqual(ids[0], ids[1]);
  gates[1].resolve('b'); // panel 1 finishes first, panel 0 still pending
  assert.equal(await p1, 'b');
  assert.equal(runner.pending(actionKey('placeBet', 'r1', 0, 5, null)), true, 'panel 0 is still in flight');
  gates[0].resolve('a');
  assert.equal(await p0, 'a');
  // the same panel in another round is another action
  const rounds: string[] = [];
  const g = deferred<string>();
  void runner.money(actionKey('placeBet', 'r2', 0, 5, null), (id) => (rounds.push(id), g.promise));
  void runner.money(actionKey('placeBet', 'r3', 0, 5, null), (id) => (rounds.push(id), g.promise));
  assert.equal(rounds.length, 2);
  g.resolve('x');
  await tick();
}

// retries reuse one request id; only transport failures are retried; only with request dedupe
{
  const runner = createActionRunner(dedupe, { retry: noSleep });
  const ids: string[] = [];
  const reply = await runner.money('flaky', async (id) => {
    ids.push(id);
    if (ids.length < 3) throw lost();
    return 'done';
  });
  assert.equal(reply, 'done');
  assert.equal(ids.length, 3);
  assert.equal(new Set(ids).size, 1, 'every retry of one action carries the same request id');

  const attempts: string[] = [];
  await assert.rejects(
    runner.money('always-lost', async (id) => (attempts.push(id), Promise.reject(lost()))),
    { code: 'NETWORK' },
  );
  assert.equal(attempts.length, 3, 'attempts are capped');

  const definite: string[] = [];
  await assert.rejects(
    runner.money('refused', async (id) => (definite.push(id), Promise.reject(new ApiError('INSUFFICIENT_BALANCE')))),
    { code: 'INSUFFICIENT_BALANCE' },
  );
  assert.equal(definite.length, 1, 'a server answer is final: no retry');
  const bug: string[] = [];
  await assert.rejects(
    runner.money('bug', async (id) => (bug.push(id), Promise.reject(new TypeError('boom')))),
    TypeError,
  );
  assert.equal(bug.length, 1, 'a client bug is not retried as if it were a network problem');
}

// no deduplication on the backend: no automatic retry of a money call, but a read still retries
{
  for (const api of [{}, { capabilities: { requestDedupe: false } }]) {
    const runner = createActionRunner(api, { retry: noSleep });
    let calls = 0;
    await assert.rejects(
      runner.money('bet', async () => (calls++, Promise.reject(lost()))),
      { code: 'NETWORK' },
    );
    assert.equal(calls, 1, 'money is sent once when the backend cannot deduplicate');
    let reads = 0;
    const value = await runner.read('status', async () => {
      if (++reads < 3) throw lost();
      return 'fresh';
    });
    assert.equal(value, 'fresh');
    assert.equal(reads, 3);
  }
}

// an unknown outcome keeps its request id for the next tap; a definite answer clears it
{
  const runner = createActionRunner({}, { retry: noSleep });
  const ids: string[] = [];
  await assert.rejects(runner.money('bet', async (id) => (ids.push(id), Promise.reject(lost()))));
  await assert.rejects(runner.money('bet', async (id) => (ids.push(id), Promise.reject(lost()))));
  assert.equal(ids[0], ids[1], 'tapping again after a lost answer repeats the same action');
  await runner.money('bet', async (id) => (ids.push(id), 'ok'));
  assert.equal(ids[2], ids[0]);
  await runner.money('bet', async (id) => (ids.push(id), 'ok'));
  assert.notEqual(ids[3], ids[0], 'once settled, the next action has a new id');
  await assert.rejects(runner.money('bet', async (id) => (ids.push(id), Promise.reject(new ApiError('ROUND_CLOSED')))));
  await runner.money('bet', async (id) => (ids.push(id), 'ok'));
  assert.notEqual(ids[5], ids[4], 'after the server refused, the request id is not kept');
}

// ----- replay after a lost response on the three mock backends: never debits or pays twice -----
let seedState = 1;
const rnd = () => (seedState = (seedState * 1664525 + 1013904223) % 2 ** 32) / 2 ** 32;
const lms = (s: number) => {
  let x = s;
  return () => (x = (x * 1664525 + 1013904223) % 2 ** 32) / 2 ** 32;
};

// Higher or Lower: the pick reaches the server, its answer is lost, the retry reuses the request id
{
  const server = createHigherLower({ latencyMs: 0, random: rnd });
  const init = await server.init();
  const market = init.round.markets.find((m) => m.available)!.id;
  const stake = 5;
  const sent: string[] = [];
  const api = loseResponses(server, ['pick'], (_m, call) => call === 1);
  const runner = createActionRunner(api, { retry: noSleep });
  const reply = await runner.money(actionKey('pick', init.round.id, market, stake), (id) => {
    sent.push(id);
    return api.pick(init.round.id, market, stake, id);
  });
  assert.equal(sent.length, 2, 'the answer was lost once, so the pick was sent again');
  assert.equal(new Set(sent).size, 1);
  assert.equal(reply.balance, init.balance - stake, 'the stake was taken once');
  assert.equal(reply.run.stake, stake);

  // the same through a double tap plus a user re-tap after retries run out
  const flaky = loseResponses(createHigherLower({ latencyMs: 0, random: lms(2) }), ['pick'], (_m, call) => call <= 3);
  const init2 = await flaky.init();
  const market2 = init2.round.markets.find((m) => m.available)!.id;
  const runner2 = createActionRunner(flaky, { retry: noSleep });
  const send2 = (id: string) => flaky.pick(init2.round.id, market2, 5, id);
  await assert.rejects(runner2.money('pick', send2), { code: 'NETWORK' }); // 3 attempts, all answers lost
  const again = await runner2.money('pick', send2); // the player taps again: same action, same id
  assert.equal(again.balance, init2.balance - 5, 'three lost answers and a re-tap still debit once');
}

// Higher or Lower cash-out: paid once
{
  let now = 1_000_000;
  const clock = createMockServerClock({ skewMs: 0, base: () => now });
  let done = false;
  for (let s = 1; s <= 80 && !done; s++) {
    const server = createHigherLower({ latencyMs: 0, random: lms(s), clock, bettingMs: 1000, nextRoundDelayMs: 0 });
    const init = await server.init();
    const market = init.round.markets.filter((m) => m.available).sort((a, b) => a.price - b.price)[0].id;
    await server.pick(init.round.id, market, 10, 'p1');
    now = init.round.timing.closesAt + 1;
    const settled = await server.result(init.round.id);
    if (settled.outcome !== 'won') continue;
    done = true;
    now = settled.round.timing.opensAt;
    const api = loseResponses(server, ['cashOut'], (_m, call) => call === 1);
    const runner = createActionRunner(api, { retry: noSleep });
    const paid = await runner.money('cash', (id) => api.cashOut(id));
    const expected = settled.balance + paid.amount;
    assert.equal(paid.balance, expected, 'cash-out credited once');
    assert.equal(paid.amount, settled.run!.cashValue);
  }
  assert.ok(done, 'found a seed with a winning first pick');
}

// Acca Crash: place, cancel and cash-out replays
{
  const now = 1_000_000;
  const clock = createMockServerClock({ skewMs: 0, base: () => now });
  const server = createAcca({ latencyMs: 0, random: lms(7), clock, startBalance: 1000 });
  const init = await server.init();
  const id = init.round.id;
  const api = loseResponses(server, ['placeBet', 'cancelBet'], (_m, call) => call === 1);
  const runner = createActionRunner(api, { retry: noSleep });
  const bet = await runner.money(actionKey('placeBet', id, 0, 10, null), (rid) => api.placeBet(id, 0, 10, null, rid));
  assert.equal(bet.balance, 990, 'a bet whose answer was lost is placed once');
  assert.equal(bet.bets.length, 1);
  assert.equal((await server.init()).balance, 990);
  // without the shared request id the replay is refused, which is what the id prevents
  await assert.rejects(server.placeBet(id, 0, 10, null, 'fresh-id'), { code: 'BET_EXISTS' });
  // panel 1 is independent of panel 0
  const other = await runner.money(actionKey('placeBet', id, 1, 5, null), (rid) => api.placeBet(id, 1, 5, null, rid));
  assert.equal(other.balance, 985);
  assert.equal(other.bets.length, 2);
  // a lost cancel refunds once
  const cancelled = await runner.money(actionKey('cancelBet', id, 0), (rid) => api.cancelBet(id, 0, rid));
  assert.equal(cancelled.balance, 995, 'the refund of a cancel whose answer was lost is paid once');
  assert.equal((await server.init()).balance, 995);
}
{
  let ranCash = false;
  for (let s = 1; s <= 100 && !ranCash; s++) {
    let now = 1_000_000;
    const clock = createMockServerClock({ skewMs: 0, base: () => now });
    const server = createAcca({ latencyMs: 0, random: lms(s), clock, startBalance: 1000 });
    const init = await server.init();
    const id = init.round.id;
    await server.placeBet(id, 0, 20, null, 'b0');
    now = init.round.timing.closesAt + 400;
    if ((await server.status(id)).crashed) continue;
    ranCash = true;
    const api = loseResponses(server, ['cashOut'], (_m, call) => call === 1);
    const runner = createActionRunner(api, { retry: noSleep });
    const reply = await runner.money(actionKey('cashOut', id, 0), (rid) => api.cashOut(id, 0, rid));
    const bet = reply.bets[0];
    assert.equal(bet.status, 'cashed');
    assert.equal(reply.balance, 980 + bet.payout, 'paid once');
    assert.equal((await server.init()).balance, 980 + bet.payout, 'the server balance agrees');
  }
  assert.ok(ranCash);
}

// Last Man Standing: start, pick and cash-out replays (a repeat used to fail with GAME_ACTIVE, TEAM_USED or GAME_OVER)
{
  const server = createLms({ latencyMs: 0, random: lms(3), startBalance: 100 });
  const api = loseResponses(server, ['start', 'pick', 'cashOut'], (_m, call) => call === 1);
  const runner = createActionRunner(api, { retry: noSleep });
  const started = await runner.money(actionKey('start', 'epl', 'easy', 5), (id) => api.start('epl', 'easy', 5, id));
  assert.equal(started.balance, 95, 'start with a lost answer takes the stake once');
  assert.equal((await server.init()).balance, 95);
  const game = started.game;
  const fixture = game.schedule[0][0];
  const code = fixture.probs[0] >= fixture.probs[2] ? fixture.home : fixture.away;
  const picked = await runner.money(actionKey('pick', game.id, code), (id) => api.pick(game.id, code, id));
  assert.equal(picked.game.used.length, 1, 'the pick was applied once');
  assert.equal(picked.game.history.length, 1);
}
{
  let ranCash = false;
  for (let s = 1; s <= 100 && !ranCash; s++) {
    const server = createLms({ latencyMs: 0, random: lms(s), startBalance: 100 });
    const g = (await server.start('epl', 'easy', 10, 'st')).game;
    const f = g.schedule[0][0];
    const pick = await server.pick(g.id, f.probs[0] >= f.probs[2] ? f.home : f.away, 'pk');
    if (!pick.won) continue;
    ranCash = true;
    const api = loseResponses(server, ['cashOut'], (_m, call) => call === 1);
    const runner = createActionRunner(api, { retry: noSleep });
    const cash = await runner.money(actionKey('cashOut', g.id), (id) => api.cashOut(g.id, id));
    assert.equal(cash.balance, 90 + cash.amount, 'banked once');
    assert.equal((await server.init()).balance, 90 + cash.amount);
  }
  assert.ok(ranCash);
}

console.log('actions.check: ok');
