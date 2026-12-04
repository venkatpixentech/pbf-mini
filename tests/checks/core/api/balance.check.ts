// Self-check: node --experimental-strip-types --no-warnings tests/checks/core/api/balance.check.ts
// The client balance only ever follows the newest server snapshot, whatever order the replies arrive in.
import assert from 'node:assert/strict';

import { createBalanceStore } from '../../../../src/core/api/balance.ts';
import { createMockServerClock } from '../../../../src/core/models/mockClock.ts';
import { createMockServer } from '../../../../src/games/accacrash/api/mockServer.ts';
import type { StatusResponse } from '../../../../src/games/accacrash/api/types.ts';

// ordering by wallet version
{
  const wallet = createBalanceStore({ balance: 100, balanceSeq: 0 });
  assert.equal(wallet.apply({ balance: 90, balanceSeq: 2 }), 'applied');
  assert.equal(wallet.get(), 90);
  assert.equal(wallet.apply({ balance: 100, balanceSeq: 1 }), 'stale', 'an older wallet version never wins');
  assert.equal(wallet.get(), 90, 'no roll back');
  assert.equal(wallet.apply({ balance: 90, balanceSeq: 2 }), 'unchanged', 'the same version again');
  assert.equal(
    wallet.apply({ balance: 95, balanceSeq: 2 }),
    'unchanged',
    'same version, different number: first one stays',
  );
  assert.equal(wallet.get(), 90);
  assert.equal(wallet.apply({ balance: 120, balanceSeq: 3 }), 'applied');
  assert.equal(wallet.seq, 3);
  // serverTime does not override a version when both carry one
  assert.equal(wallet.apply({ balance: 1, balanceSeq: 2, serverTime: 9e12 }), 'stale');
}

// no wallet version: server time orders, equal times fall back to arrival order
{
  const wallet = createBalanceStore({ balance: 100, serverTime: 1000 });
  assert.equal(wallet.apply({ balance: 80, serverTime: 1500 }), 'applied');
  assert.equal(wallet.apply({ balance: 100, serverTime: 1200 }), 'stale', 'older server time is ignored');
  assert.equal(wallet.get(), 80);
  assert.equal(wallet.apply({ balance: 70, serverTime: 1500 }), 'applied', 'same millisecond: arrival order');
  assert.equal(wallet.get(), 70);
}

// no ordering data at all: the reply applies (arrival order), and later metadata still orders
{
  const wallet = createBalanceStore({ balance: 10 });
  assert.equal(wallet.apply({ balance: 20 }), 'applied');
  assert.equal(wallet.apply({ balance: 30, balanceSeq: 5 }), 'applied');
  assert.equal(wallet.apply({ balance: 25 }), 'applied', 'a reply without metadata cannot be ordered');
  assert.equal(wallet.apply({ balance: 99, balanceSeq: 4 }), 'stale');
}

// a malformed number never replaces a real balance; listeners fire only on a change
{
  const wallet = createBalanceStore({ balance: 50, balanceSeq: 1 });
  let calls = 0;
  const off = wallet.subscribe(() => calls++);
  assert.equal(wallet.apply({ balance: NaN, balanceSeq: 2 }), 'stale');
  assert.equal(wallet.apply({ balance: Infinity, balanceSeq: 2 }), 'stale');
  assert.equal(wallet.get(), 50);
  wallet.apply({ balance: 50, balanceSeq: 2 }); // newer version, same number
  assert.equal(calls, 0, 'no notification when the number is unchanged');
  wallet.apply({ balance: 60, balanceSeq: 3 });
  assert.equal(calls, 1);
  off();
  wallet.apply({ balance: 70, balanceSeq: 4 });
  assert.equal(calls, 1, 'unsubscribed');
}

// Acca Crash integration: overlapping replies from the real mock server
const lcg = (s: number) => {
  let x = s;
  return () => (x = (x * 1664525 + 1013904223) % 2 ** 32) / 2 ** 32;
};

async function autoCashOutScenario(s: number) {
  let now = 1_000_000;
  const clock = createMockServerClock({ skewMs: 0, base: () => now });
  const api = createMockServer({ latencyMs: 0, random: lcg(s), clock, startBalance: 1000 });
  const init = await api.init();
  const wallet = createBalanceStore(init);
  const id = init.round.id;
  wallet.apply(await api.placeBet(id, 0, 10, 1.5, 'bet-0'));
  assert.equal(wallet.get(), 990);
  now = init.round.timing.closesAt + 1000; // running, before 1.5x
  const early: Promise<StatusResponse> = api.status(id); // asked now, answered late
  now += 30_000; // far past the 1.5x moment
  const late = await api.status(id);
  if (late.bets[0].status !== 'cashed') return null; // this seed crashed below 1.5x
  return { api, wallet, id, early, late, init, advance: (ms: number) => (now += ms) };
}

let ran = false;
for (let s = 1; s <= 200 && !ran; s++) {
  const sc = await autoCashOutScenario(s);
  if (!sc) continue;
  ran = true;
  const { wallet, early, late } = sc;
  // the newer status (with the auto cash-out) arrives first, the older one overtakes it on the wire
  assert.equal(wallet.apply(late), 'applied');
  assert.equal(wallet.get(), 1005, 'auto cash-out of 10 at 1.5x is credited');
  const old = await early;
  assert.equal(old.balance, 990, 'the old status carries the old balance');
  assert.equal(wallet.apply(old), 'stale', 'the older status is recognised');
  assert.equal(wallet.get(), 1005, 'the old status cannot roll the balance back');
}
assert.ok(ran, 'found a seed with an auto cash-out');

// a cash-out reply overtaken by an older status
{
  let ranCash = false;
  for (let s = 1; s <= 200 && !ranCash; s++) {
    let now = 1_000_000;
    const clock = createMockServerClock({ skewMs: 0, base: () => now });
    const api = createMockServer({ latencyMs: 0, random: lcg(s), clock, startBalance: 1000 });
    const init = await api.init();
    const wallet = createBalanceStore(init);
    const id = init.round.id;
    wallet.apply(await api.placeBet(id, 1, 20, null, 'bet-1'));
    now = init.round.timing.closesAt + 500;
    const probe = await api.status(id);
    if (probe.crashed) continue;
    ranCash = true;
    const stale = api.status(id); // issued before the cash-out
    now += 200;
    const cash = await api.cashOut(id, 1, 'cash-1');
    assert.ok(cash.balance > 980, 'cash-out pays');
    assert.equal(wallet.apply(cash), 'applied');
    const after = wallet.get();
    assert.equal(wallet.apply(await stale), 'stale');
    assert.equal(wallet.get(), after, 'the status issued before the cash-out does not undo it');
    // and the order the screen sees in the other direction is also fine
    const w2 = createBalanceStore(init);
    w2.apply(await stale);
    w2.apply(cash);
    assert.equal(w2.get(), after);
  }
  assert.ok(ranCash, 'found a seed that is still running at the cash-out');
}

console.log('balance.check: ok');
