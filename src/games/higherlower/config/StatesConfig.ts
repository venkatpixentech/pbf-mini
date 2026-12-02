// Higher or Lower: the round phases the screen shows, in order (a round engine, so one next phase each).
// The SERVER owns the round: it opens and closes betting and settles by its own clock. These phases only follow it.
import { defineStates } from '../../../core/config/GameConfig.ts';

export const statesConfig = defineStates({
  initial: 'betting',
  states: {
    betting: { next: ['locked'] }, // ends when server time reaches closesAt (display)
    locked: { next: ['reveal'] }, // waits for the server's result
    reveal: { next: ['result'] }, // the card animation; advances when the scene reports REVEAL_DONE
    result: { next: ['betting'] }, // lasts until the next round has opened on the server
  },
});
