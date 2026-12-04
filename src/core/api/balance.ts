// One client-side wallet per game. Every reply that carries the balance goes through `apply`, which takes the
// server's number as it is and refuses a reply that is older than one already applied. The client never computes
// a balance: a stale reply (a slow status poll overtaken by a cash-out) must not roll the display back.
import type { BalanceReply } from './types.ts';

/** applied: shown. unchanged: same wallet version as already shown. stale: older than what is shown, ignored. */
export type BalanceApplyResult = 'applied' | 'unchanged' | 'stale';

export type BalanceStore = {
  get(): number;
  /** Highest wallet version applied, when the backend sends one. */
  readonly seq: number | undefined;
  subscribe(listener: () => void): () => void;
  /** Accepts a mutation, status or init reply. */
  apply(reply: BalanceReply): BalanceApplyResult;
};

const compare = (a: number, b: number): 'newer' | 'same' | 'older' => (a > b ? 'newer' : a < b ? 'older' : 'same');

/**
 * Ordering, strongest first:
 * 1. `balanceSeq` on both: strictly newer applies, equal is `unchanged`, lower is `stale`.
 * 2. else `serverTime` on both: older is `stale`; equal applies (the arrival order decides within one millisecond).
 * 3. else (no metadata to compare): arrival order, the reply applies.
 */
export function createBalanceStore(initial: BalanceReply): BalanceStore {
  let balance = initial.balance;
  let seq = initial.balanceSeq;
  let time = initial.serverTime;
  const listeners = new Set<() => void>();

  return {
    get: () => balance,
    get seq() {
      return seq;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    apply(reply) {
      if (!Number.isFinite(reply.balance)) return 'stale'; // never let a malformed reply replace a real balance
      if (reply.balanceSeq !== undefined && seq !== undefined) {
        const order = compare(reply.balanceSeq, seq);
        if (order === 'older') return 'stale';
        if (order === 'same') return 'unchanged';
      } else if (reply.serverTime !== undefined && time !== undefined && reply.serverTime < time) {
        return 'stale';
      }
      if (reply.balanceSeq !== undefined) seq = seq === undefined ? reply.balanceSeq : Math.max(seq, reply.balanceSeq);
      if (reply.serverTime !== undefined)
        time = time === undefined ? reply.serverTime : Math.max(time, reply.serverTime);
      if (reply.balance !== balance) {
        balance = reply.balance;
        for (const listener of [...listeners]) listener();
      }
      return 'applied';
    },
  };
}
