// One typed Pixi config per game, written as `{ ... } satisfies PixiGameConfig` in pixi/config/PixiGameConfig.ts.
// Replaces the legacy GameConfig, AssetConfig and SoundLoadConfig; no Pixi import so it runs in Node.
import { type BurstConfig, validateBurst } from '../display/PixParticleStep.ts';
import { type SoundGameConfig, validateSoundConfig } from '../../core/audio/SoundConfig.ts';
import type { StageAsset } from '../stage/scene.ts';
import type { Fit } from '../display/layout.ts';
import {
  type AssetBundleDef,
  type AssetDef,
  type SpineAssetDef,
  type SpineViewConfig,
  validateAssets,
  validateBundles,
  validateSpineAssets,
  validateSpineViews,
} from './viewConfig.ts';

export type PixiGameConfig = {
  /** Passed to defineGame as `preload`. */
  preload: StageAsset[];
  /** Started with startBurst. */
  effects?: Record<string, BurstConfig>;
  /** PixiStage `assets`. */
  assets?: AssetDef[];
  /** AssetLoader.initAssets, then acquireBundles. */
  bundles?: AssetBundleDef[];
  /** PixiStage `spine`, plus views for PixSpine.create. */
  spine?: { assets: SpineAssetDef[]; views: Record<string, SpineViewConfig> };
  /** Loaded lazily by `useSound`; not Pixi-specific. */
  sounds?: SoundGameConfig;
  /** Scenes apply layout.stageFit on every resize. */
  design?: { width: number; height: number; fit?: Fit };
};

/** Called by each game's config.check.ts. */
export function validatePixiConfig(c: PixiGameConfig, where = 'pixiConfig'): void {
  const seen = new Set<string>();
  for (const a of c.preload) {
    if (!a.alias || !a.src) throw new Error(`${where}.preload: every asset needs an alias and a src`);
    if (seen.has(a.alias)) throw new Error(`${where}.preload: duplicate alias "${a.alias}"`);
    seen.add(a.alias);
  }
  for (const [name, effect] of Object.entries(c.effects ?? {})) validateBurst(effect, `${where}.effects.${name}`);
  if (c.assets) validateAssets(c.assets, `${where}.assets`);
  if (c.bundles) validateBundles(c.bundles, `${where}.bundles`);
  if (c.spine) {
    validateSpineAssets(c.spine.assets, `${where}.spine.assets`);
    validateSpineViews(c.spine.views, c.spine.assets, `${where}.spine.views`);
  }
  if (c.sounds) validateSoundConfig(c.sounds, `${where}.sounds`);
  if (c.design && !(c.design.width > 0 && c.design.height > 0))
    throw new Error(`${where}.design: width and height must be above 0`);
}
