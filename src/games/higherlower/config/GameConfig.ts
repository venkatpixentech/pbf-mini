// Higher or Lower: identity and game settings. index.ts registers the game with the shared boot from this file.
import type { GameConfig } from '../../../core/config/GameConfig.ts';

export const gameConfig = {
  id: 'higherlower',
  title: 'Higher or Lower',
  version: '0.1.0',
  renderer: 'pixi', // the card reveal is a Pixi scene; everything else is React
  // English only for now; add a language by adding public/assets/common/locale/<lang>.json and public/assets/higherlower/locale/<lang>.json
  translations: { languages: ['en'], gameText: true },
  // Markets, odds, stakes and round timing all come from the (mock) API; the client has no game settings of its own.
  settings: {},
} as const satisfies GameConfig;
