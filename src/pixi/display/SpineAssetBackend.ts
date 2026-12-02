// Pixi side of Spine asset loading for SpineAssets.ts, kept apart so that file stays Pixi-free and runs in Node.
import { Assets, Cache, path } from 'pixi.js';

import { registerAsset } from '../stage/preload';
import type { SpineAssetDef } from '../config/viewConfig';
import { createSpineAssets, type SpineAssets, type SpineBackend } from './SpineAssets';
import { loadSpineRuntime } from './SpineRuntime';

/** Also releases the atlas page images: unloading the atlas alias alone leaves those textures behind. */
export function createPixiSpineBackend(ensureRuntime: () => Promise<unknown> = loadSpineRuntime): SpineBackend {
  const aliases = (d: SpineAssetDef) => [`${d.id}Data`, `${d.id}Atlas`] as const;
  // Pixi shares an atlas file between assets, so it is released only when no loaded asset names it.
  const atlasHolders = new Map<string, Set<string>>();
  return {
    async ensureRuntime() {
      await ensureRuntime();
    },
    async load(d) {
      const [skeleton, atlas] = aliases(d);
      registerAsset({ alias: skeleton, src: d.skeleton });
      registerAsset({ alias: atlas, src: d.atlas });
      (atlasHolders.get(d.atlas) ?? atlasHolders.set(d.atlas, new Set()).get(d.atlas)!).add(d.id);
      await Assets.load([skeleton, atlas]);
    },
    async unload(d) {
      const [skeleton, atlas] = aliases(d);
      // resolved as the runtime's atlas loader does, before the atlas is disposed
      const pages: string[] = [];
      const loaded = Assets.cache.get(atlas) as { pages?: Array<{ name: string }> } | undefined;
      const atlasSrc = Assets.resolver.resolve(atlas)?.src as string | undefined;
      if (loaded?.pages && atlasSrc) {
        let dir = path.dirname(atlasSrc);
        if (dir && dir.lastIndexOf('/') !== dir.length - 1) dir += '/';
        for (const page of loaded.pages) pages.push(path.normalize([...dir.split(path.sep), page.name].join(path.sep)));
      }
      // Spine.from caches skeleton data that points at the pages released below;
      // drop it, or the next load would draw destroyed textures.
      const parsed = `${skeleton}-${atlas}-1`;
      if (Cache.has(parsed)) Cache.remove(parsed);
      atlasHolders.get(d.atlas)?.delete(d.id);
      if (Assets.cache.has(skeleton)) await Assets.unload(skeleton);
      if (atlasHolders.get(d.atlas)?.size) {
        // another loaded asset still uses this atlas: forget only this alias
        if (Assets.cache.has(atlas)) Assets.cache.remove(atlas);
        return;
      }
      // Assets.unload would warn about cache keys another alias already removed
      if (atlasSrc) await Assets.loader.unload(atlasSrc);
      for (const page of pages) await Assets.loader.unload(page).catch(() => {});
      // Assets.unload may leave this alias in the cache when another alias once named the same file
      for (const alias of [skeleton, atlas]) if (Assets.cache.has(alias)) Assets.cache.remove(alias);
    },
  };
}

/** App-wide: stages using the same Spine asset share it. */
export const spineAssets: SpineAssets = createSpineAssets(createPixiSpineBackend());
