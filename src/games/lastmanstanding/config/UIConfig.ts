// Last Man Standing: what the React screens read.
import type { UIConfig } from '../../../core/config/GameConfig.ts';

export const uiConfig = {
  layout: { playMin: 400 },
  sections: {
    /** The "How to play" guide on the setup and play views. */
    guide: true,
  },
  timing: {
    /** How long the match playback runs before the result shows (skippable). */
    matchPlaybackMs: 9000,
  },
} satisfies UIConfig;
