// Game-level Pixi config for Higher or Lower: preload and named effects (view layout: CardRevealConfig.ts).
import type { PixiGameConfig } from 'pixi/config/GameConfigProxy';

import { preloadAssets } from '../../../../core/config/GameConfig.ts';
import { assetConfig } from '../../config/AssetConfig.ts';
import { CONFETTI_CONFIG } from './ConfettiConfig.ts';

export const PIXI_GAME_CONFIG = {
  preload: preloadAssets(assetConfig), // declared in config/AssetConfig.ts
  effects: { win: CONFETTI_CONFIG },
} satisfies PixiGameConfig;
