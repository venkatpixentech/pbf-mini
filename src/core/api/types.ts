// Shared backend contract types. No React, no Pixi: this layer runs in Node self-checks and in every game build.
import type { SessionErrorCode } from '../services/apiError.ts';

/**
 * Any reply that carries the wallet balance. The server owns the balance; the client only shows it.
 * The two optional fields order replies that overlap (see balance.ts); both are pending a confirmed backend contract.
 */
export type BalanceReply = {
  balance: number;
  /** Wallet version: grows with every change the server makes to the balance, so an older reply can be recognised. */
  balanceSeq?: number;
  /** Server clock in ms. Used for ordering only when `balanceSeq` is missing. */
  serverTime?: number;
};

/** Session fields every backend returns from init (see docs/09). */
export type CoreInit = BalanceReply & { currency: string; stakes: number[] };

/** Money errors every game backend can return. */
export type MoneyErrorCode = 'INSUFFICIENT_BALANCE' | 'INVALID_STAKE';

/** Codes shared by every game: session start and money. A game adds its own on top. */
export type CoreErrorCode = SessionErrorCode | MoneyErrorCode;

export type ApiCapabilities = {
  /**
   * The backend applies one request id once and answers a repeat with the first answer. Only then may a money-moving
   * call be retried automatically. Mock backends do; a real backend must confirm it (docs/09).
   */
  requestDedupe: boolean;
};

/** What every game backend offers; `init` keeps the game's own typed payload. */
export interface GameApi<TInit extends CoreInit = CoreInit> {
  init(): Promise<TInit>;
  /** Absent means the backend does not deduplicate: no automatic retry of money-moving calls. */
  readonly capabilities?: ApiCapabilities;
}
