import assert from 'node:assert/strict';

import { ApiError } from '../../../../../src/core/api/errors.ts';
import { createClient, type HigherLowerClientConfig } from '../../../../../src/games/higherlower/api/client.ts';
import { createMockServer } from '../../../../../src/games/higherlower/api/mockServer.ts';
import type {
  CashOutResponse,
  InitResponse,
  PickResponse,
  ResultResponse,
} from '../../../../../src/games/higherlower/api/types.ts';

const init = await createMockServer({ latencyMs: 0 }).init();
const seen: Array<{ url: string; init: RequestInit }> = [];
let session = 'first-session';
let responseBody: unknown = { data: init };
let status = 200;
let offline = false;
const config: HigherLowerClientConfig = {
  baseUrl: 'https://backend.example.test/game',
  fetch: (async (url, request) => {
    seen.push({ url: String(url), init: request! });
    if (offline) throw new TypeError('offline');
    return new Response(JSON.stringify(responseBody), { status });
  }) as typeof fetch,
  encode: (request, base) => ({
    ...base,
    url: `https://backend.example.test/game/operations/${request.op}`,
    body: JSON.stringify({ session, input: request.payload ?? {} }),
  }),
  decode: async (response) => {
    const body = await response.json();
    if (!response.ok) return body;
    if (body.data.errorCode === 42) throw new ApiError('SESSION_EXPIRED');
    return body.data;
  },
  mapError: ({ body }) => ((body as { errorNo?: number }).errorNo === 23 ? new ApiError('MAINTENANCE') : undefined),
};
const api = createClient(config);
assert.deepEqual(api.capabilities, { requestDedupe: false });
assert.deepEqual(createClient({ ...config, requestDedupe: true }).capabilities, { requestDedupe: true });
assert.equal(seen.length, 0, 'creating a client does not start a session');
const initReply: InitResponse = await api.init();
assert.deepEqual(initReply, init);
session = 'rotated-session';

const pick: PickResponse = {
  balance: 995,
  serverTime: 100,
  run: { stake: 5, value: 5, streak: 0, bonusPct: 0, cashValue: 5 },
  pick: 'H1',
};
responseBody = { data: pick };
const pickReply: PickResponse = await api.pick('round-1', 'H1', 5, 'pick-request');
assert.deepEqual(pickReply, pick);

const result: ResultResponse = {
  balance: 995,
  serverTime: 200,
  next: init.round.current,
  outcome: 'won',
  run: pick.run,
  round: init.round,
};
responseBody = { data: result };
const resultReply: ResultResponse = await api.result('round-1');
assert.deepEqual(resultReply, result);

const cashOut: CashOutResponse = { balance: 1000, amount: 5, serverTime: 300 };
responseBody = { data: cashOut };
const cashOutReply: CashOutResponse = await api.cashOut('cash-request');
assert.deepEqual(cashOutReply, cashOut);
assert.deepEqual(
  seen.map(({ url }) => url),
  ['init', 'pick', 'result', 'cashOut'].map((op) => `https://backend.example.test/game/operations/${op}`),
);
assert.deepEqual(
  seen.map(({ init: request }) => JSON.parse(request.body as string)),
  [
    { session: 'first-session', input: {} },
    { session: 'rotated-session', input: { roundId: 'round-1', market: 'H1', stake: 5 } },
    { session: 'rotated-session', input: { roundId: 'round-1' } },
    { session: 'rotated-session', input: {} },
  ],
);
assert.deepEqual(
  seen.map(({ init: request }) => (request.headers as Record<string, string>)['x-request-id']),
  [undefined, 'pick-request', undefined, 'cash-request'],
);

responseBody = { data: { errorCode: 42 } };
await assert.rejects(api.init(), { code: 'SESSION_EXPIRED' });
status = 400;
responseBody = { errorNo: 23 };
await assert.rejects(api.init(), { code: 'MAINTENANCE' });
offline = true;
const callsBeforeFailure = seen.length;
await assert.rejects(api.pick('round-1', 'H1', 5, 'retry-id'), { code: 'NETWORK' });
assert.equal(seen.length, callsBeforeFailure + 1, 'the adapter sends once and leaves retries to the action runner');

console.log('higherlower client.check: ok');
