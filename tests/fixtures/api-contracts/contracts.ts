// Type-level conformance for the family contracts (src/core/api/flows.ts), checked by `npm run typecheck`.
// Instant and draw have no game yet; this keeps them compiling and keeps their shapes honest.
import type {
  CashOutReply,
  DrawApi,
  DrawTicket,
  InstantApi,
  LiveRoundApi,
  LiveStatus,
  StartedStepSessionApi,
  StepSessionApi,
} from '../../../src/core/api/flows.ts';
import type { BalanceReply, CoreInit, GameApi } from '../../../src/core/api/types.ts';

type DiceInit = CoreInit & { minBet: number };
type DiceResult = BalanceReply & { roll: number; won: boolean };

// instant: one bet, one answer; the request id is the last argument
export const dice: InstantApi<DiceInit, [stake: number, target: number], DiceResult> = {
  init: async () => ({ balance: 0, currency: 'GBP', stakes: [1], minBet: 1 }),
  bet: async (stake, target, requestId) => ({ balance: stake - target + requestId.length, roll: 1, won: false }),
};

// draw: buy a ticket, read the result
export const keno: DrawApi<CoreInit, [picks: number[]], DrawTicket, BalanceReply & { hits: number }> = {
  init: async () => ({ balance: 0, currency: 'GBP', stakes: [] }),
  buy: async (picks, requestId) => ({ balance: picks.length, drawId: requestId }),
  result: async () => ({ balance: 0, hits: 3 }),
};

// step session with its own step name, and one that opens with `start`
export const mines: StepSessionApi<CoreInit, 'reveal', [tile: number], BalanceReply, [], CashOutReply> = {
  init: async () => ({ balance: 0, currency: 'GBP', stakes: [] }),
  reveal: async (tile, requestId) => ({ balance: tile + requestId.length }),
  cashOut: async () => ({ balance: 1, amount: 1 }),
};
export const ladder: StartedStepSessionApi<
  CoreInit,
  [stake: number],
  BalanceReply,
  'pick',
  [code: string],
  BalanceReply,
  [gameId: string],
  CashOutReply
> = {
  init: async () => ({ balance: 0, currency: 'GBP', stakes: [] }),
  start: async (stake) => ({ balance: stake }),
  pick: async (code) => ({ balance: code.length }),
  cashOut: async (gameId) => ({ balance: gameId.length, amount: 1 }),
};

// live round: polled `status` is required, `subscribe` (push) is optional
export const crash: LiveRoundApi<CoreInit, LiveStatus, { round: string }> = {
  init: async () => ({ balance: 0, currency: 'GBP', stakes: [] }),
  status: async (roundId) => ({ roundId, phase: 'running', seq: 1, serverTime: 1, balance: 0 }),
  next: async () => ({ round: 'r2' }),
};

// init keeps each game's own typed payload
export const typedInit = async (api: GameApi<DiceInit>) => (await api.init()).minBet;
// @ts-expect-error a plain GameApi<CoreInit> does not promise game fields
export const untyped = async (api: GameApi) => (await api.init()).minBet;
