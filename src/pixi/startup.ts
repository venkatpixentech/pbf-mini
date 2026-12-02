// Boot hooks for a Pixi game (`startup: pixiStartup`). It is in the boot bundle, so Pixi loads only via import().
import type { RendererStartup } from 'core/game/defineGame';

export const pixiStartup: RendererStartup = {
  preload: (assets, options) => import('./preload').then((m) => m.preloadStageAssets(assets, options)),
  warmup: () => import('./warmup').then((m) => void m.warmRenderer()),
  awaitCriticalScene: true,
};
