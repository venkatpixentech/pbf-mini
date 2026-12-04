import { useState, useSyncExternalStore } from 'react';

import { type BalanceStore, createBalanceStore } from 'core/api/balance';
import type { BalanceReply } from 'core/api/types';

/** The game's wallet: `balance` for display, `wallet.apply(reply)` for every reply that carries the balance. */
export function useWallet(init: BalanceReply): { balance: number; wallet: BalanceStore } {
  const [wallet] = useState(() => createBalanceStore(init));
  const balance = useSyncExternalStore(wallet.subscribe, wallet.get);
  return { balance, wallet };
}
