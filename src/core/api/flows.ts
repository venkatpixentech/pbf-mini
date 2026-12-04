// Thin typed contracts for the four game families (docs/02-CORE-REQUIREMENTS.md). A game's own API interface extends
// one of them and adds what is specific to it; the payload types, the rules and the view-state mapping stay in the game.
// Every call that moves money takes the request id as its last argument (see actions.ts).
import type { BalanceReply, CoreInit, GameApi } from './types.ts';

/** What a cash-out answers: the amount paid and the new balance. */
export type CashOutReply = BalanceReply & { amount: number };

/** The arguments of a money-moving call, ending with its request id. */
type WithRequestId<Args extends unknown[]> = [...Args, requestId: string];

/**
 * Instant result (Dice, Limbo, Plinko): one bet, one answer. Both the bet and the result come from the server.
 * No game uses it yet.
 */
export interface InstantApi<
  TInit extends CoreInit,
  TBetArgs extends unknown[],
  TResult extends BalanceReply,
> extends GameApi<TInit> {
  bet(...args: WithRequestId<TBetArgs>): Promise<TResult>;
}

/**
 * Step and cash out (Higher or Lower, Last Man Standing, later Mines): steps advance a session, cash-out pays it.
 * The step keeps the game's own name (`pick` in both existing games), given as `TStepName`.
 * A session that opens with its own call (Last Man Standing `start`) uses StartedStepSessionApi.
 */
export type StepSessionApi<
  TInit extends CoreInit,
  TStepName extends string,
  TStepArgs extends unknown[],
  TStep extends BalanceReply,
  TCashOutArgs extends unknown[],
  TCashOut extends CashOutReply,
> = GameApi<TInit> &
  Record<TStepName, (...args: WithRequestId<TStepArgs>) => Promise<TStep>> & {
    cashOut(...args: WithRequestId<TCashOutArgs>): Promise<TCashOut>;
  };

/** A step session whose stake is taken by an explicit `start` call. */
export type StartedStepSessionApi<
  TInit extends CoreInit,
  TStartArgs extends unknown[],
  TStart extends BalanceReply,
  TStepName extends string,
  TStepArgs extends unknown[],
  TStep extends BalanceReply,
  TCashOutArgs extends unknown[],
  TCashOut extends CashOutReply,
> = StepSessionApi<TInit, TStepName, TStepArgs, TStep, TCashOutArgs, TCashOut> & {
  start(...args: WithRequestId<TStartArgs>): Promise<TStart>;
};

/** The state of a live round the server publishes; `seq` grows with every state of that round. */
export type LiveStatus = BalanceReply & { roundId: string; seq: number; phase: string; serverTime: number };

/**
 * Live round (Crash, Acca Crash): everyone shares a server-timed round. The client reads the round by polling
 * `status` or by receiving pushed updates (`subscribe`); both feed the same apply path (liveFeed.ts).
 * Bets and cash-outs are game-specific and stay on the game's own interface.
 */
export interface LiveRoundApi<TInit extends CoreInit, TStatus extends LiveStatus, TNext> extends GameApi<TInit> {
  status(roundId: string): Promise<TStatus>;
  /** Fails until the server opens the next round; a repeat returns the same round. */
  next(): Promise<TNext>;
  /** Push transport (a socket). Optional: without it the client polls `status`. Returns the unsubscribe. */
  subscribe?(roundId: string, onUpdate: (status: TStatus) => void, onError: (error: unknown) => void): () => void;
}

/** The server confirms a ticket for a draw; the result comes once the draw has run. */
export type DrawTicket = BalanceReply & { drawId: string };

/**
 * Bingo and number draw (Keno, bingo): buy a ticket, then read the draw's result. `result` is repeatable.
 * No game uses it yet.
 */
export interface DrawApi<
  TInit extends CoreInit,
  TTicketArgs extends unknown[],
  TTicket extends DrawTicket,
  TDrawResult extends BalanceReply,
> extends GameApi<TInit> {
  buy(...args: WithRequestId<TTicketArgs>): Promise<TTicket>;
  result(drawId: string): Promise<TDrawResult>;
}
