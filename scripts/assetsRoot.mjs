import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const localAssetsRoot = fileURLToPath(new URL('../public/assets', import.meta.url));
export const assetsRoot = resolve(process.env.ASSETS_ROOT ?? process.env.PBF_ASSETS_ROOT ?? localAssetsRoot);
export const GAME_ASSET_FOLDERS = ['images', 'spines', 'fonts', 'locale', 'sounds/mp3', 'sounds/ogg'];
