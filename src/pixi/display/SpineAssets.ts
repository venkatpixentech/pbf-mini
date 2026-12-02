// The shared asset registry (AssetRegistry.ts) applied to Spine assets, keyed by id.
import {
  type AssetBackend,
  type AssetLease,
  type AssetRegistry,
  createAssetRegistry,
} from '../assets/AssetRegistry.ts';
import type { SpineAssetDef } from '../config/viewConfig.ts';

export type SpineBackend = AssetBackend<SpineAssetDef> & {
  /** Called before every load; may be called often. */
  ensureRuntime(): Promise<void>;
};

export type SpineLease = Omit<AssetLease, 'keys'> & { ids: string[] };

export type SpineAssets = {
  acquire(defs: SpineAssetDef[]): SpineLease;
  /** For tests and the harness. */
  stats: AssetRegistry<SpineAssetDef>['stats'];
};

const sameFiles = (a: SpineAssetDef, b: SpineAssetDef) => a.skeleton === b.skeleton && a.atlas === b.atlas;

export function createSpineAssets(
  backend: SpineBackend,
  onUnloadError: (id: string, error: unknown) => void = (id, error) =>
    console.warn(`[spine] unload ${id} failed`, error),
): SpineAssets {
  const registry = createAssetRegistry<SpineAssetDef>(backend, {
    keyOf: (d) => d.id,
    same: sameFiles,
    label: 'Spine asset',
    onUnloadError,
  });
  return {
    acquire(defs) {
      const { keys, ...lease } = registry.acquire(defs);
      return { ...lease, ids: keys };
    },
    stats: registry.stats,
  };
}
