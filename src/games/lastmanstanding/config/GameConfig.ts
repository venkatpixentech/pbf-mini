// Last Man Standing: identity and game settings. index.ts registers the game with the shared boot from this file.
import type { GameConfig } from '../../../core/config/GameConfig.ts';

export const gameConfig = {
  id: 'lastmanstanding',
  title: 'Last Man Standing',
  version: '0.1.0',
  renderer: 'dom', // plain React: the boot never loads Pixi for this game
  // English only. Its screens still have hard-coded English text (moving it into public/assets/lastmanstanding/locale/ is a separate step)
  translations: { languages: ['en'], gameText: false },
  settings: {
    /** Game weeks on the prize ladder (display). The mock API decides when a game is won and pays out. */
    rounds: 20,
  },
} as const satisfies GameConfig;
