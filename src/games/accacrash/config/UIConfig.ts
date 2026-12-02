// Acca Crash: what the React screen reads.
import type { UIConfig } from '../../../core/config/GameConfig.ts';

export const uiConfig = {
  layout: { playMin: 440 },
  sections: {
    /** The splash shown on every load (as the prototype does). */
    intro: true,
  },
  timing: {
    /** How often the screen asks the API for the round status while a run is live. */
    pollMs: 100,
  },
} satisfies UIConfig;
