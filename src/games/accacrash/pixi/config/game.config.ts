// Game-level Pixi config for Acca Crash: nothing to preload (the curve is drawn from code), no effects yet.
import type { PixiGameConfig } from 'pixi/GameConfigProxy';

import { preloadAssets } from '../../../../core/config/gameConfig.ts';
import { assetConfig } from '../../config/AssetConfig.ts';

export const accaCrashPixiConfig = {
  preload: preloadAssets(assetConfig),
} satisfies PixiGameConfig;
