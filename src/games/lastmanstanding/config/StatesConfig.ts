// Last Man Standing: the views the screen shows and the moves between them. The screen refuses any other move.
// The mock API still decides every result, prize and balance; these states only follow its answers.
import { defineStates } from '../../../core/config/GameConfig.ts';

export const statesConfig = defineStates({
  initial: 'setup',
  states: {
    setup: { next: ['play'] }, // start a game
    play: { next: ['match', 'banked'] }, // pick a team (the match plays), or cash out
    match: { next: ['play', 'banked', 'setup'] }, // next game week, cash out from the result, or a new game after a loss
    banked: { next: ['setup'] }, // new game
  },
});

export type LmsState = keyof typeof statesConfig.states;
