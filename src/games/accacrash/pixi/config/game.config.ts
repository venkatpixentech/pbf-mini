// Game-level Pixi config for Acca Crash: what the first screen preloads (from config/AssetConfig.ts: nothing, the
// curve is drawn from code) and the named effects its scene can start (none yet). Per-view layout stays in
// crashCurve.config.ts.
import type { PixiGameConfig } from 'pixi/GameConfigProxy';

import { preloadAssets } from '../../../../core/config/gameConfig.ts';
import { assetConfig } from '../../config/AssetConfig.ts';

export const accaCrashPixiConfig = {
  preload: preloadAssets(assetConfig),
} satisfies PixiGameConfig;
