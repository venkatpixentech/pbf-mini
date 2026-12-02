// Loads plain canvas assets and bundles as ref-counted leases, with a timeout and one retry per file.
// Adapted from the legacy corelib/models/services/AssetLoader.ts.
import { Assets } from 'pixi.js';

import { assetUrl } from 'core/app/assetUrl';
import { runQueue } from 'core/app/loadQueue';

import { type AssetBackend, type AssetLease, createAssetRegistry } from './AssetRegistry';
import { type ConcreteAsset, expandAssets, findBundle, sameAsset } from './AssetLoaderStep';
import { DeviceProxy } from '../config/DeviceConfigProxy';
import { registerAsset } from '../stage/preload';
import { type AssetBundleDef, type AssetDef, validateAssets, validateBundles } from '../config/viewConfig';

/** Per attempt; a slow network gets one retry before the lease fails. */
const LOAD_TIMEOUT_MS = 15_000;

const fonts = new Map<string, FontFace>();

const backend: AssetBackend<ConcreteAsset> = {
  async load(a) {
    if (a.loader === 'font') {
      await runQueue(
        [a.alias],
        async () => {
          const face = new FontFace(a.family!, `url(${assetUrl(a.src)})`);
          await face.load();
          document.fonts.add(face);
          fonts.set(a.alias, face);
        },
        { timeoutMs: LOAD_TIMEOUT_MS, retries: 1 },
      );
      return;
    }
    registerAsset({ alias: a.alias, src: a.src });
    // Pixi removes a failed load from its cache, so the retry really requests the file again.
    await runQueue([a.alias], (alias) => Assets.load(alias), { timeoutMs: LOAD_TIMEOUT_MS, retries: 1 });
  },
  async unload(a) {
    if (a.loader === 'font') {
      const face = fonts.get(a.alias);
      if (face) document.fonts.delete(face);
      fonts.delete(a.alias);
      return;
    }
    if (Assets.cache.has(a.alias)) await Assets.unload(a.alias);
  },
};

/** Shared by every stage, so one alias loaded by two stages is one load. */
export const assetRegistry = createAssetRegistry<ConcreteAsset>(backend, {
  keyOf: (a) => a.alias,
  same: sameAsset,
  label: 'Asset',
});

/** `ready` resolves when all are loaded. */
export function acquireAssets(defs: AssetDef[]): AssetLease {
  return assetRegistry.acquire(expandAssets(defs, DeviceProxy.config.assetResolution));
}

class AssetLoaderClass {
  private bundles: AssetBundleDef[] = [];

  /** Validated here, not at load time. */
  public initAssets(bundles: AssetBundleDef[]): void {
    validateBundles(bundles);
    this.bundles = bundles;
  }

  public hasBundle(id: string): boolean {
    return this.bundles.some((b) => b.id === id);
  }

  /** One lease for all; throws for an unknown bundle. */
  public acquireBundles(ids: string | string[]): AssetLease {
    const list = typeof ids === 'string' ? [ids] : ids;
    const defs = list.flatMap((id) => findBundle(this.bundles, id).assets);
    validateAssets(
      defs.filter((d, i) => defs.findIndex((x) => x.alias === d.alias) === i),
      'bundles',
    );
    return acquireAssets(defs);
  }
}

export const AssetLoader = new AssetLoaderClass();
