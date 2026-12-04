// Self-check: node --experimental-strip-types --no-warnings tests/checks/core/api/transport.check.ts
// The HTTP transport: cancellation, timeouts, credentials and typed failures, all with an injected fetch.
import assert from 'node:assert/strict';

import { ApiError, isRetryable, TransportError } from '../../../../src/core/api/errors.ts';
import { type ApiRequest, createHttpTransport } from '../../../../src/core/api/transport.ts';

const TOKEN = 'secret-token-value';
type Seen = { url: string; init: RequestInit };
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const withFetch = (handler: (url: string, init: RequestInit) => Promise<Response>, seen: Seen[] = []) =>
  ((url: string, init: RequestInit) => {
    seen.push({ url, init });
    return handler(url, init);
  }) as unknown as typeof fetch;

const hang = (_url: string, init: RequestInit) =>
  new Promise<Response>((_, reject) =>
    init.signal!.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))),
  );

const failure = async (promise: Promise<unknown>) => {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('expected a rejection');
};

// default encoding, credentials and auth: one POST per op, JSON, request id header, no cookies unless asked
{
  const seen: Seen[] = [];
  let tokenNow = TOKEN;
  const transport = createHttpTransport({
    baseUrl: 'https://api.example.test/game/',
    fetch: withFetch(async () => json({ ok: 1 }), seen),
    authHeaders: () => ({ authorization: `Bearer ${tokenNow}` }),
  });
  const reply = await transport.send<{ ok: number }>({ op: 'placeBet', payload: { stake: 5 }, requestId: 'r-1' });
  assert.deepEqual(reply, { ok: 1 });
  assert.equal(seen[0].url, 'https://api.example.test/game/placeBet');
  assert.equal(seen[0].init.method, 'POST');
  assert.equal(seen[0].init.credentials, 'omit', 'cookies are not sent unless the adapter asks');
  assert.equal(seen[0].init.body, '{"stake":5}');
  const headers = seen[0].init.headers as Record<string, string>;
  assert.equal(headers['x-request-id'], 'r-1');
  assert.equal(headers.authorization, `Bearer ${TOKEN}`);
  tokenNow = 'rotated';
  await transport.send({ op: 'init' });
  assert.equal(
    (seen[1].init.headers as Record<string, string>).authorization,
    'Bearer rotated',
    'auth is read per request',
  );
  assert.equal((seen[1].init.headers as Record<string, string>)['x-request-id'], undefined, 'no id, no header');
}

// credentials, encode, decode and mapError are adapter configuration
{
  const seen: Seen[] = [];
  const transport = createHttpTransport({
    baseUrl: 'https://api.example.test',
    credentials: 'include',
    fetch: withFetch(async () => json({ data: { balance: 9 } }), seen),
    encode: (request: ApiRequest, base) => ({
      ...base,
      url: `https://api.example.test/v2?op=${request.op}`,
      method: 'PUT',
      headers: { ...base.headers, 'idempotency-key': request.requestId ?? '' },
    }),
    decode: async (response) => ((await response.json()) as { data: unknown }).data,
  });
  assert.deepEqual(await transport.send({ op: 'init', requestId: 'k' }), { balance: 9 });
  assert.equal(seen[0].url, 'https://api.example.test/v2?op=init');
  assert.equal(seen[0].init.method, 'PUT');
  assert.equal(seen[0].init.credentials, 'include');
  assert.equal((seen[0].init.headers as Record<string, string>)['idempotency-key'], 'k');

  const mapped = createHttpTransport({
    baseUrl: 'https://api.example.test',
    fetch: withFetch(async () => json({ errorNo: 2300 }, 400)),
    mapError: ({ body }) => ((body as { errorNo?: number }).errorNo === 2300 ? new ApiError('SESSION_EXPIRED') : null),
  });
  const mappedError = await failure(mapped.send({ op: 'init' }));
  assert.ok(
    mappedError instanceof ApiError && mappedError.code === 'SESSION_EXPIRED',
    'the adapter maps its own table',
  );
}

// typed failures
{
  const t = (handler: Parameters<typeof withFetch>[0], extra: { timeoutMs?: number } = {}) =>
    createHttpTransport({ baseUrl: 'https://api.example.test', fetch: withFetch(handler), ...extra });

  const game = await failure(t(async () => json({ code: 'INVALID_STAKE' }, 400)).send({ op: 'x' }));
  assert.ok(game instanceof ApiError && !(game instanceof TransportError) && game.code === 'INVALID_STAKE');
  assert.equal(isRetryable(game), false, 'a game error is a definite answer, never retried');
  const nested = await failure(t(async () => json({ error: { code: 'ROUND_CLOSED' } }, 409)).send({ op: 'x' }));
  assert.ok(nested instanceof ApiError && nested.code === 'ROUND_CLOSED');

  const server = await failure(t(async () => new Response('', { status: 503 })).send({ op: 'x' }));
  assert.ok(server instanceof TransportError && server.code === 'SERVER_ERROR' && server.status === 503);
  assert.equal(isRetryable(server), true);

  const client = await failure(t(async () => new Response('nope', { status: 404 })).send({ op: 'x' }));
  assert.ok(client instanceof TransportError && client.code === 'BAD_RESPONSE' && client.status === 404);
  assert.equal(isRetryable(client), false);

  const offline = await failure(
    t(async () => {
      throw new TypeError('Failed to fetch');
    }).send({ op: 'x' }),
  );
  assert.ok(offline instanceof TransportError && offline.code === 'NETWORK');
  assert.equal(isRetryable(offline), true);

  const garbled = await failure(t(async () => new Response('<html>', { status: 200 })).send({ op: 'x' }));
  assert.ok(garbled instanceof TransportError && garbled.code === 'BAD_RESPONSE');
  assert.equal(isRetryable(garbled), false);
}

// timeouts and cancellation
{
  const transport = createHttpTransport({ baseUrl: 'https://api.example.test', fetch: withFetch(hang), timeoutMs: 20 });
  const slow = await failure(transport.send({ op: 'x' }));
  assert.ok(slow instanceof TransportError && slow.code === 'TIMEOUT' && isRetryable(slow));
  const perCall = await failure(
    createHttpTransport({ baseUrl: 'https://api.example.test', fetch: withFetch(hang), timeoutMs: 60_000 }).send({
      op: 'x',
      timeoutMs: 10,
    }),
  );
  assert.ok(perCall instanceof TransportError && perCall.code === 'TIMEOUT', 'a call can set its own deadline');

  const controller = new AbortController();
  const pending = failure(transport.send({ op: 'x', signal: controller.signal, timeoutMs: 60_000 }));
  setTimeout(() => controller.abort(), 5);
  const cancelled = await pending;
  assert.ok(cancelled instanceof TransportError && cancelled.code === 'ABORTED' && !isRetryable(cancelled));

  let called = false;
  const spy = createHttpTransport({
    baseUrl: 'https://api.example.test',
    fetch: withFetch(async () => {
      called = true;
      return json({});
    }),
  });
  const already = new AbortController();
  already.abort();
  const early = await failure(spy.send({ op: 'x', signal: already.signal }));
  assert.ok(early instanceof TransportError && early.code === 'ABORTED');
  assert.equal(called, false, 'an already-cancelled call never reaches the network');
}

// credentials: a failing token source is a session problem; the token is never in an error
{
  const noToken = createHttpTransport({
    baseUrl: 'https://api.example.test',
    fetch: withFetch(async () => json({})),
    authHeaders: () => {
      throw new Error(`no token ${TOKEN}`);
    },
  });
  const e = await failure(noToken.send({ op: 'init' }));
  assert.ok(e instanceof ApiError && e.code === 'SESSION_INVALID');
  assert.ok(
    !String(e.message).includes(TOKEN) && !JSON.stringify(e).includes(TOKEN) && !String(e.stack).includes(TOKEN),
  );

  const failing = createHttpTransport({
    baseUrl: 'https://api.example.test',
    fetch: withFetch(async () => {
      throw new TypeError(`offline ${TOKEN}`);
    }),
    authHeaders: () => ({ authorization: `Bearer ${TOKEN}` }),
  });
  const net = await failure(failing.send({ op: 'init', payload: { token: TOKEN } }));
  assert.ok(net instanceof TransportError);
  assert.ok(
    !String(net.message).includes(TOKEN) && !JSON.stringify(net).includes(TOKEN),
    'no credential in a transport error',
  );
}

// Explicit paths preserve nested routes and query strings; GET sends no JSON body.
{
  const seen: Seen[] = [];
  const transport = createHttpTransport({
    baseUrl: 'https://api.example.test/games/',
    fetch: withFetch(async () => json({ balance: 100 }), seen),
  });
  await transport.send({ op: 'cashOut', endpoint: '/round/cashout', payload: { roundId: 'r' }, requestId: 'r-1' });
  assert.equal(seen[0].url, 'https://api.example.test/games/round/cashout');
  assert.equal((seen[0].init.headers as Record<string, string>)['x-request-id'], 'r-1');
  await transport.send({ op: 'status', endpoint: 'round/status?roundId=r', method: 'GET', payload: { ignored: true } });
  assert.equal(seen[1].url, 'https://api.example.test/games/round/status?roundId=r');
  assert.equal(seen[1].init.method, 'GET');
  assert.equal(seen[1].init.body, undefined);
  await transport.send({
    op: 'preferences',
    endpoint: 'https://external.example.test/preferences',
    method: 'PUT',
    payload: { sound: true },
  });
  assert.equal(seen[2].url, 'https://external.example.test/preferences');
  assert.equal(seen[2].init.method, 'PUT');
  assert.equal(seen[2].init.body, '{"sound":true}');
}

// A decoder can translate a successful HTTP envelope containing a business error.
{
  const sessionError = new ApiError('SESSION_EXPIRED');
  const transport = createHttpTransport({
    baseUrl: 'https://api.example.test',
    fetch: withFetch(async () => json({ data: { errorCode: 42 } })),
    decode: async (response) => {
      const body = await response.json();
      if (body.data.errorCode === 42) throw sessionError;
      return body.data;
    },
  });
  assert.equal(await failure(transport.send({ op: 'init' })), sessionError);
  assert.equal(isRetryable(sessionError), false);
  const malformed = createHttpTransport({
    baseUrl: 'https://api.example.test',
    fetch: withFetch(async () => json({})),
    decode: () => {
      throw new Error('malformed payload');
    },
  });
  const error = await failure(malformed.send({ op: 'init' }));
  assert.ok(error instanceof TransportError && error.code === 'BAD_RESPONSE');
}

console.log('transport.check: ok');
