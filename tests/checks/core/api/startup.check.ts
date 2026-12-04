// Self-check: node --experimental-strip-types --no-warnings tests/checks/core/api/startup.check.ts
// Typed init and startup errors for all three games, and for transport failures at init.
import assert from 'node:assert/strict';

import { ApiError, TransportError } from '../../../../src/core/api/errors.ts';
import { createHttpTransport } from '../../../../src/core/api/transport.ts';
import type { CoreInit, GameApi } from '../../../../src/core/api/types.ts';
import { sessionFailureCode, startupErrorScreen } from '../../../../src/core/app/startupError.ts';
import { createMockServer as createAcca } from '../../../../src/games/accacrash/api/mockServer.ts';
import type { InitResponse as AccaInit } from '../../../../src/games/accacrash/api/types.ts';
import { createMockServer as createHigherLower } from '../../../../src/games/higherlower/api/mockServer.ts';
import type { InitResponse as HigherLowerInit } from '../../../../src/games/higherlower/api/types.ts';
import { createMockServer as createLms } from '../../../../src/games/lastmanstanding/api/mockServer.ts';
import type { InitResponse as LmsInit } from '../../../../src/games/lastmanstanding/api/types.ts';

// each game's init keeps its own typed payload on top of CoreInit (compile-time: these assignments are typed)
const core = (init: CoreInit) => {
  assert.equal(typeof init.balance, 'number');
  assert.equal(typeof init.currency, 'string');
  assert.ok(Array.isArray(init.stakes) && init.stakes.length > 0);
  assert.equal(typeof init.balanceSeq, 'number', 'the mock wallet publishes its version');
};
const hl: GameApi<HigherLowerInit> = createHigherLower({ latencyMs: 0, currency: 'EUR' });
const acca: GameApi<AccaInit> = createAcca({ latencyMs: 0, currency: 'EUR' });
const lms: GameApi<LmsInit> = createLms({ latencyMs: 0, currency: 'EUR' });
const hlInit: HigherLowerInit = await hl.init();
const accaInit: AccaInit = await acca.init();
const lmsInit: LmsInit = await lms.init();
for (const init of [hlInit, accaInit, lmsInit]) {
  core(init);
  assert.equal(init.currency, 'EUR');
}
assert.ok(hlInit.round.markets.length === 6 && hlInit.round.current.name);
assert.ok(accaInit.round.cards.length === 3 && Array.isArray(accaInit.history) && accaInit.autoOptions.length > 0);
assert.ok(lmsInit.leagues.length > 0 && lmsInit.modes.length > 0);
for (const api of [hl, acca, lms]) assert.deepEqual(api.capabilities, { requestDedupe: true });

// session errors at init map to the same blocking screens for every game
const mocks: Array<[string, (code: 'MAINTENANCE' | 'SESSION_EXPIRED' | 'SESSION_INVALID') => GameApi]> = [
  ['higherlower', (initError) => createHigherLower({ latencyMs: 0, initError })],
  ['accacrash', (initError) => createAcca({ latencyMs: 0, initError })],
  ['lastmanstanding', (initError) => createLms({ latencyMs: 0, initError })],
];
const screens = {
  MAINTENANCE: 'maintenance',
  SESSION_EXPIRED: 'sessionExpired',
  SESSION_INVALID: 'sessionInvalid',
} as const;
for (const [game, make] of mocks)
  for (const [code, screen] of Object.entries(screens)) {
    let error: unknown;
    try {
      await make(code as keyof typeof screens).init();
    } catch (e) {
      error = e;
    }
    assert.ok(error instanceof ApiError, `${game} ${code}: init rejects with an ApiError`);
    assert.equal(sessionFailureCode(error), code, `${game} ${code}: the code reaches the boot unchanged`);
    assert.equal(startupErrorScreen(sessionFailureCode(error)), screen, `${game} ${code}: blocking screen`);
  }

// transport failures at init reach the connection screens; a server error is "unable to start"
{
  const screenFor = (e: unknown) => startupErrorScreen(sessionFailureCode(e));
  assert.equal(screenFor(new TransportError('TIMEOUT')), 'timeout');
  assert.equal(screenFor(new TransportError('NETWORK')), 'network');
  assert.equal(screenFor(new TransportError('SERVER_ERROR', { status: 500 })), 'sessionInvalid');
  assert.equal(screenFor(new TransportError('BAD_RESPONSE')), 'sessionInvalid');
  assert.equal(screenFor(new Error('anything else')), 'network', 'no usable answer is a connection problem');

  const httpInit = async (fetch: typeof globalThis.fetch, timeoutMs = 1000) =>
    createHttpTransport({ baseUrl: 'https://api.example.test', fetch, timeoutMs })
      .send({ op: 'init' })
      .then(
        () => null,
        (e: unknown) => e,
      );
  const offline = await httpInit((async () => {
    throw new TypeError('Failed to fetch');
  }) as unknown as typeof fetch);
  assert.equal(screenFor(offline), 'network');
  const slow = await httpInit(
    ((_u: string, init: RequestInit) =>
      new Promise((_, reject) =>
        init.signal!.addEventListener('abort', () => reject(new Error('abort'))),
      )) as unknown as typeof fetch,
    20,
  );
  assert.equal(screenFor(slow), 'timeout');
  const maintenance = await httpInit(
    (async () => new Response(JSON.stringify({ code: 'MAINTENANCE' }), { status: 503 })) as unknown as typeof fetch,
  );
  assert.equal(screenFor(maintenance), 'maintenance', 'a game or session code in the body wins over the status');
}

console.log('startup.check: ok');
