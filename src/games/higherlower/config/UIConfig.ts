// Higher or Lower: what the React screen reads.
import type { UIConfig } from '../../../core/config/GameConfig.ts';

export const uiConfig = {
  layout: { playMin: 380 },
  sections: {
    /** The splash shown once, before the first round. */
    intro: true,
    /** The 4-step coach shown once, after the splash. */
    tutorial: true,
    /** The simulated "other players" feed in the info section. */
    feed: true,
  },
  timing: {
    /** The result stays on screen at least this long. */
    resultMinMs: 1600,
  },
  storage: {
    /** Bump the suffix to show the splash or the coach again to everyone. */
    introSeen: 'pbf-hol:seen-v1',
    tutorialDone: 'pbf-hol:ftueDone-v1',
  },
} satisfies UIConfig;
