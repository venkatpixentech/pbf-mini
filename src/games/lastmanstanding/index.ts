// Game entry: the only file the core reads. It is in the boot bundle, so keep imports light.
import { gameFonts, preloadAssets } from 'core/config/gameConfig';
import { defineGame } from 'core/game/defineGame';
import { mockInitError } from 'core/services/mockTransport';

import { createMockServer } from './api/mockServer';
import { assetConfig } from './config/AssetConfig';
import { gameConfig } from './config/GameConfig';

export default defineGame({
  id: gameConfig.id,
  title: gameConfig.title,
  renderer: gameConfig.renderer,
  translations: gameConfig.translations,
  fonts: gameFonts(assetConfig), // the fonts config/AssetConfig.ts declares
  preload: preloadAssets(assetConfig), // the images config/AssetConfig.ts marks preload
  // MOCK: replace with the real backend client once the contract exists (docs/09-BACKEND-INTEGRATION.md, Q1).
  createApi: (launch) => createMockServer({ currency: launch.currency ?? 'GBP', initError: mockInitError() }),
  loadScreen: () => import('./LastManStandingScreen').then((m) => m.LastManStandingScreen),
});
