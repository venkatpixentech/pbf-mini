// The id, title and renderer of a game, read from its config/GameConfig.ts (the source of truth) as text, so tools that
// run before TypeScript (Vite's config, check-games, bundle-report, verify-scaffold) agree on them without importing it.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** `root` is the games folder (default src/games). Throws when a field is not written as plain text. */
export function readGameMeta(id, root = 'src/games') {
  const file = join(root, id, 'config', 'GameConfig.ts');
  const text = readFileSync(file, 'utf8');
  const field = (name, pattern) => {
    const value = new RegExp(`^\\s*${name}:\\s*${pattern}`, 'm').exec(text)?.[1];
    if (value === undefined) throw new Error(`${file}: write ${name} as text, e.g. ${name}: '...'`);
    return value;
  };
  return {
    id: field('id', "'([^']+)'"),
    title: field('title', "'([^']+)'"),
    renderer: field('renderer', "'(pixi|dom)'"),
  };
}

/**
 * The font files a game's first screen needs (its AssetConfig font assets marked preload), paths under the assets root.
 * Imports the game's AssetConfig.ts (Node 22 runs TypeScript that only uses `import type` and relative .ts imports).
 */
export async function readFirstScreenFonts(id, root = 'src/games') {
  const { pathToFileURL } = await import('node:url');
  const { resolve } = await import('node:path');
  const { assetConfig } = await import(pathToFileURL(resolve(root, id, 'config', 'AssetConfig.ts')).href);
  return assetConfig.assets.filter((a) => a.font && a.preload).map((a) => a.src);
}
