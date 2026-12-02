// Acca Crash: the round phases the screen shows, in order (a round engine, so one next phase each).
// The SERVER owns the round: it opens and closes betting, starts the run and ends it. These phases only follow it.
import { defineStates } from '../../../core/config/GameConfig.ts';

export const statesConfig = defineStates({
  initial: 'betting',
  states: {
    betting: { next: ['running'] }, // ends when server time reaches closesAt
    running: { next: ['ended'] }, // ends when the server reports the crash
    ended: { next: ['betting'] }, // lasts until the next round opens on the server
  },
});
