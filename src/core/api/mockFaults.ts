// MOCK ONLY: network faults for the mock backends, used by self-checks to prove retry safety.
import { TransportError } from './errors.ts';

type Method = (...args: never[]) => Promise<unknown>;

/**
 * The call reaches the server and takes effect, but its answer is lost on the way back, as when a connection drops.
 * `shouldLose` gets the method name and its 1-based call count. Returns a new object; `api` is untouched.
 */
export function loseResponses<A extends object>(
  api: A,
  methods: ReadonlyArray<keyof A & string>,
  shouldLose: (method: string, call: number) => boolean,
): A {
  const wrapped: Record<string, unknown> = { ...(api as Record<string, unknown>) };
  const calls = new Map<string, number>();
  for (const name of methods) {
    const original = (api as Record<string, unknown>)[name] as Method;
    wrapped[name] = (...args: never[]) => {
      const call = (calls.get(name) ?? 0) + 1;
      calls.set(name, call);
      const sent = original.apply(api, args); // the server acts now
      return shouldLose(name, call) ? sent.then(() => Promise.reject(new TransportError('NETWORK'))) : sent;
    };
  }
  return wrapped as A;
}
