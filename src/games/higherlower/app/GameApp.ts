// Game definition and startup wiring. index.ts re-exports it, so it is in the boot bundle: keep imports light.
import { gameFonts, preloadAssets } from 'core/config/GameConfig';
import { defineGame } from 'core/app/defineGame';
import { mockInitError } from 'core/services/mockTransport';
import { pixiStartup } from 'pixi/stage/startup';

import { createMockServer } from '../api/mockServer';
import { assetConfig } from '../config/AssetConfig';
import { gameConfig } from '../config/GameConfig';

export default defineGame({
  id: gameConfig.id,
  title: gameConfig.title,
  renderer: gameConfig.renderer,
  translations: gameConfig.translations,
  fonts: gameFonts(assetConfig), // the fonts config/AssetConfig.ts declares
  startup: pixiStartup, // preloads, warms Pixi and waits for the critical stage, all through import()
  preload: preloadAssets(assetConfig), // the images config/AssetConfig.ts marks preload
  // MOCK: select api/client.ts here after supplying the confirmed backend mapping (docs/09-BACKEND-INTEGRATION.md).
  createApi: (launch) => createMockServer({ currency: launch.currency ?? 'GBP', initError: mockInitError() }),
  loadScreen: () => import('../views/HigherLowerScreen').then((m) => m.HigherLowerScreen),
});
