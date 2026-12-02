// Game-level Pixi config for Acca Crash: nothing to preload (the curve is drawn from code), no effects yet.
import type { PixiGameConfig } from 'pixi/config/GameConfigProxy';

import { preloadAssets } from '../../../../core/config/GameConfig.ts';
import { assetConfig } from '../../config/AssetConfig.ts';

export const PIXI_GAME_CONFIG = {
  preload: preloadAssets(assetConfig),
} satisfies PixiGameConfig;
