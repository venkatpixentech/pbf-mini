// Game-level Pixi config for Higher or Lower: what the first screen preloads (from config/AssetConfig.ts) and the named effects its scene can
// start. Per-view layout and timings stay in the view configs (cardReveal.config.ts); this file only gathers what
// the shared Pixi core needs from the game.
import type { PixiGameConfig } from 'pixi/GameConfigProxy';

import { firstSceneAssets } from '../../../../core/config/gameConfig.ts';
import { assetConfig } from '../../config/AssetConfig.ts';
import { confettiConfig } from './confetti.config.ts';

export const higherLowerPixiConfig = {
  preload: firstSceneAssets(assetConfig), // declared in config/AssetConfig.ts
  effects: { win: confettiConfig },
} satisfies PixiGameConfig;
