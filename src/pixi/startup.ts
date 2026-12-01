// The boot hooks of a Pixi game (core/game/defineGame.ts, RendererStartup), set as `startup: pixiStartup` in its
// index.ts. index.ts is in the boot bundle, so this file imports no Pixi code: each hook loads it through import().
// New file, no legacy equivalent: the old framework booted Pixi directly instead of through a renderer-neutral boot.
import type { RendererStartup } from 'core/game/defineGame';

export const pixiStartup: RendererStartup = {
  preload: (assets, options) => import('./preload').then((m) => m.preloadStageAssets(assets, options)),
  warmup: () => import('./warmup').then((m) => void m.warmRenderer()),
  awaitCriticalScene: true,
};
