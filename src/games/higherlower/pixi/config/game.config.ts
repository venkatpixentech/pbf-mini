// Game-level Pixi config for Higher or Lower: preload and named effects (view layout: cardReveal.config.ts).
import type { PixiGameConfig } from 'pixi/GameConfigProxy';

import { preloadAssets } from '../../../../core/config/gameConfig.ts';
import { assetConfig } from '../../config/AssetConfig.ts';
import { confettiConfig } from './confetti.config.ts';

export const higherLowerPixiConfig = {
  preload: preloadAssets(assetConfig), // declared in config/AssetConfig.ts
  effects: { win: confettiConfig },
} satisfies PixiGameConfig;
