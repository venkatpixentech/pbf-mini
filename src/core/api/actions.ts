// Duplicate-tap and retry protection for the calls a screen makes, built on models/actionGuard.
// - One action key = one request in flight; a second tap on the same key shares its promise.
// - Every retry of an action reuses its request id. When the outcome is still unknown (no answer from the server),
//   the next tap on the same key reuses it too, so a lost response can never debit or pay twice on a deduplicating backend.
// - Money-moving calls are retried automatically only when the backend declares `requestDedupe`.
import { type ActionGuard, createActionGuard, type RetryPolicy, retryWithSameKey } from '../models/actionGuard.ts';
import { isRetryable } from './errors.ts';
import type { ApiCapabilities } from './types.ts';

/**
 * Builds the key of one action. Include everything that makes it a different action: the name, the round or game,
 * the panel and the payload (stake, market, selection). Distinct actions never share a key, so they never block or
 * answer each other; the same action tapped twice does.
 */
export const actionKey = (name: string, ...scope: Array<string | number | null | undefined>): string =>
  [name, ...scope.map((part) => encodeURIComponent(String(part ?? '')))].join(':');

export type ActionRunnerOptions = {
  retry?: Pick<RetryPolicy, 'attempts' | 'delayMs' | 'sleep'>;
  guard?: ActionGuard;
};

export type ActionRunner = {
  /**
   * A call that moves money. `send` gets the request id and must send it to the backend.
   * Retried on a transport failure only when the backend deduplicates by request id.
   */
  money<T>(key: string, send: (requestId: string) => Promise<T>): Promise<T>;
  /** A repeatable read: retried on a transport failure whatever the backend. */
  read<T>(key: string, send: () => Promise<T>): Promise<T>;
  /** Only the duplicate-tap protection, for a call that does its own retrying. */
  single<T>(key: string, run: () => Promise<T>): Promise<T>;
  pending(key: string): boolean;
};

export function createActionRunner(
  api: { readonly capabilities?: ApiCapabilities },
  { retry, guard = createActionGuard() }: ActionRunnerOptions = {},
): ActionRunner {
  // keys whose last attempt ended without an answer: the next tap on the key is the same action, so same id
  const unresolved = new Map<string, string>();

  return {
    money(key, send) {
      const policy: RetryPolicy = api.capabilities?.requestDedupe
        ? { ...retry, shouldRetry: isRetryable }
        : { attempts: 1 };
      return guard.run(key, async (fresh) => {
        const requestId = unresolved.get(key) ?? fresh;
        try {
          const reply = await retryWithSameKey(send, policy, requestId);
          unresolved.delete(key);
          return reply;
        } catch (error) {
          if (isRetryable(error)) unresolved.set(key, requestId);
          else unresolved.delete(key); // the server answered: that request id is settled
          throw error;
        }
      });
    },
    read(key, send) {
      return guard.run(key, () => retryWithSameKey(() => send(), { ...retry, shouldRetry: isRetryable }));
    },
    single: (key, run) => guard.run(key, run),
    pending: (key) => guard.pending(key),
  };
}
