// Acca Crash backend contract; the mock implements it today (docs/09-BACKEND-INTEGRATION.md).
// The server owns the round timeline, crash point, boosts, cash-outs and balance; the client only displays and polls.
import type { LiveRoundApi } from '../../../core/api/flows.ts';
import type { BalanceReply, CoreErrorCode } from '../../../core/api/types.ts';

export type Tier = 'gold' | 'silver' | 'bronze';
export type Panel = 0 | 1;
export type Nation = 'Brazil' | 'England' | 'France' | 'Germany' | 'Italy' | 'Portugal' | 'Spain' | 'Turkey' | 'Random';
export const NATIONS: Nation[] = [
  'Brazil',
  'England',
  'France',
  'Germany',
  'Italy',
  'Portugal',
  'Spain',
  'Turkey',
  'Random',
];

/** When this player scores during the run, the multiplier jumps by `boost`. */
export type ScorerCard = { id: string; name: string; club: string; nation: Nation; tier: Tier; boost: number };

export type GoalEvent = { atMs: number; minute: number; scorer: string; club: string; mine: boolean; boost: number };

export type BetStatus = 'placed' | 'cashed' | 'lost';
export type Bet = {
  panel: Panel;
  stake: number;
  autoCashOut: number | null;
  status: BetStatus;
  cashedAt: number | null;
  payout: number;
};

/** Server timeline in server ms; `serverTime` only syncs the client clock for countdowns (core/models/serverClock). */
export type RoundTiming = { serverTime: number; opensAt: number; closesAt: number };

export type RoundInfo = { id: string; cards: ScorerCard[]; timing: RoundTiming };

export type InitResponse = BalanceReply & {
  currency: string;
  stakes: number[];
  autoOptions: number[];
  round: RoundInfo;
  history: number[];
};
export type BetResponse = BalanceReply & { serverTime: number; bets: Bet[] };
/** Shared round vocabulary (core/models/roundTracker); completed means crashed. */
export type StatusPhase = 'bettingOpen' | 'running' | 'completed';
export type StatusResponse = BalanceReply & {
  roundId: string;
  phase: StatusPhase;
  /** Lets the client drop delayed or duplicate snapshots. */
  seq: number;
  serverTime: number;
  /** After the crash: server time at which the next round opens. */
  nextOpensAt: number | null;
  elapsedMs: number;
  multiplier: number;
  crashed: boolean;
  crashPoint: number | null; // revealed only after the crash
  goals: GoalEvent[];
  bets: Bet[];
};
export type NextRoundResponse = { serverTime: number; round: RoundInfo; history: number[] };

export type ApiErrorCode =
  | CoreErrorCode
  | 'ROUND_CLOSED'
  | 'ROUND_NOT_OPEN'
  | 'ROUND_NOT_STARTED'
  | 'ROUND_NOT_READY'
  | 'INVALID_AUTO'
  | 'NO_BET'
  | 'BET_EXISTS';

export { ApiError } from '../../../core/services/apiError.ts';

/**
 * Live-round contract (core/api/flows.ts): `status` is polled (or pushed through `subscribe`) and `next` opens the next
 * round. Bets, cancels and cash-outs are Acca Crash's own, one per panel.
 */
export interface AccaCrashApi extends LiveRoundApi<InitResponse, StatusResponse, NextRoundResponse> {
  /** One bet per panel per round. Retries reuse `requestId`, so the server never takes the stake twice. */
  placeBet(
    roundId: string,
    panel: Panel,
    stake: number,
    autoCashOut: number | null,
    requestId: string,
  ): Promise<BetResponse>;
  cancelBet(roundId: string, panel: Panel, requestId: string): Promise<BetResponse>;
  /** Server-evaluated round state; the client only reads. A snapshot with a lower `seq` than one seen is stale. */
  status(roundId: string): Promise<StatusResponse>;
  cashOut(roundId: string, panel: Panel, requestId: string): Promise<StatusResponse>;
  /** Fails with ROUND_NOT_READY until the server opens the next round; repeats return the same round. */
  next(): Promise<NextRoundResponse>;
}
