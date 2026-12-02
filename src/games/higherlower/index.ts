// Game entry: the only file the core reads. Everything else in this folder belongs to the game.
// Keep imports here light: this file is in the boot bundle. The screen loads through loadScreen. Identity and
// assets come from config/ (GameConfig.ts, AssetConfig.ts), the game's source of truth.
import { gameFonts, preloadAssets } from 'core/config/gameConfig';
import { defineGame } from 'core/game/defineGame';
import { mockInitError } from 'core/services/mockTransport';
import { pixiStartup } from 'pixi/startup';

import { createMockServer } from './api/mockServer';
import { assetConfig } from './config/AssetConfig';
import { gameConfig } from './config/GameConfig';

export default defineGame({
  id: gameConfig.id,
  title: gameConfig.title,
  renderer: gameConfig.renderer,
  translations: gameConfig.translations,
  fonts: gameFonts(assetConfig), // the fonts config/AssetConfig.ts declares
  startup: pixiStartup, // preloads, warms Pixi and waits for the critical stage, all through import()
  preload: preloadAssets(assetConfig), // the images config/AssetConfig.ts marks preload
  // MOCK: replace with the real backend client once the contract exists (docs/09-BACKEND-INTEGRATION.md, Q1).
  createApi: (launch) => createMockServer({ currency: launch.currency ?? 'GBP', initError: mockInitError() }),
  loadScreen: () => import('./HigherLowerScreen').then((m) => m.HigherLowerScreen),
});
