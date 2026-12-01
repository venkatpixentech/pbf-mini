// Acca Crash: identity and game settings. index.ts registers the game with the shared boot from this file.
import type { GameConfig } from '../../../core/config/gameConfig.ts';

export const gameConfig = {
  id: 'accacrash',
  title: 'Acca Crash',
  version: '0.1.0',
  renderer: 'pixi', // the crash curve is a Pixi scene; everything else is React
  // The crash point, boosts, stakes and round timeline all come from the (mock) API; no client game settings.
  // English only for now; add a language by adding public/assets/common/locale/<lang>.json and public/assets/accacrash/locale/<lang>.json
  translations: { languages: ['en'], gameText: true },
  settings: {},
} as const satisfies GameConfig;
