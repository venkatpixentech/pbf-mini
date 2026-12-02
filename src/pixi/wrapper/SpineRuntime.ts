// The only importer of the Spine runtime, via import() so it stays a lazy chunk (enforced by check:games).
// Importing it also registers Spine's asset loaders with Pixi.
import type * as SpineModule from '@pixi/spine-pixi';

export type SpineRuntime = typeof SpineModule;

let pending: Promise<SpineRuntime> | null = null;

/** A failed load is forgotten, so the next call retries. */
export function loadSpineRuntime(): Promise<SpineRuntime> {
  pending ??= import('@pixi/spine-pixi').catch((error: unknown) => {
    pending = null;
    throw error;
  });
  return pending;
}
