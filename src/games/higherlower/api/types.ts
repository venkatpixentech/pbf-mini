// Higher or Lower backend contract; the mock implements it today (docs/09-BACKEND-INTEGRATION.md).
// The server owns outcomes, prices and the round timeline; the client never decides them.
import type { CashOutReply, StepSessionApi } from '../../../core/api/flows.ts';
import type { BalanceReply, CoreErrorCode } from '../../../core/api/types.ts';
import type { Card } from '../models/Card.ts';

export type { Card };

/** "At least" markets: H2 wins if next OVR >= current + 2, L1 if next <= current - 1. */
export type MarketId = 'H1' | 'H2' | 'H3' | 'L1' | 'L2' | 'L3';

export type Market = { id: MarketId; label: string; price: number; available: boolean };

/** Server timeline in server ms; picks outside it are rejected. `serverTime` only syncs countdowns. */
export type RoundTiming = { serverTime: number; opensAt: number; closesAt: number };

export type RoundInfo = { id: string; current: Card; markets: Market[]; timing: RoundTiming };

/** A run starts with a stake, multiplies by the price on every correct pick, and is lost on a wrong one. */
export type Run = { stake: number; value: number; streak: number; bonusPct: number; cashValue: number };

export type Outcome = 'won' | 'lost' | 'no-pick';

export type InitResponse = BalanceReply & { currency: string; stakes: number[]; round: RoundInfo };
export type PickResponse = BalanceReply & { serverTime: number; run: Run; pick: MarketId };
/** Settled once on the server; asking again returns the same answer. */
export type ResultResponse = BalanceReply & {
  serverTime: number;
  next: Card;
  outcome: Outcome;
  run: Run | null;
  /** The next round; it may open later than now (`timing.opensAt`). */
  round: RoundInfo;
};
export type CashOutResponse = CashOutReply & { serverTime: number };

export type ApiErrorCode =
  CoreErrorCode | 'ROUND_CLOSED' | 'ROUND_NOT_OPEN' | 'ROUND_NOT_CLOSED' | 'MARKET_UNAVAILABLE' | 'NO_RUN';

export { ApiError } from '../../../core/services/apiError.ts';

/** Step-session contract (core/api/flows.ts): `pick` is the step, and the first pick of a run takes its stake. */
export interface HigherLowerApi extends StepSessionApi<
  InitResponse,
  'pick',
  [roundId: string, market: MarketId, stake: number],
  PickResponse,
  [],
  CashOutResponse
> {
  /** `stake` applies only with no active run. Retries reuse `requestId` so the stake is never taken twice. */
  pick(roundId: string, market: MarketId, stake: number, requestId: string): Promise<PickResponse>;
  /** Idempotent; fails with ROUND_NOT_CLOSED if asked before the server closed the round. */
  result(roundId: string): Promise<ResultResponse>;
  cashOut(requestId: string): Promise<CashOutResponse>;
}
