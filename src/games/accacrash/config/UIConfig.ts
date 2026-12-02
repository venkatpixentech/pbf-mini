// Acca Crash: what the React screen reads.
import type { UIConfig } from '../../../core/config/GameConfig.ts';

export const uiConfig = {
  layout: { playMin: 440 },
  sections: {
    /** The splash shown on every load (as the prototype does). */
    intro: true,
    /** The simulated "other players" bets in the info section. */
    crowd: true,
  },
  timing: {
    /** How often the screen asks the API for the round status while a run is live. */
    pollMs: 100,
  },
  display: {
    /** Simulated players shown in the crowd, and the stakes they bet (display only; never sent to the API). */
    crowdSize: 12,
    crowdStakes: [10, 20, 50, 100, 200],
  },
} satisfies UIConfig;
