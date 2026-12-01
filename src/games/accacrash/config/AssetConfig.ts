// Acca Crash: every local file the game loads. The curve is drawn from code, so the scene needs no files; the scorer
// cards (React) show a country flag from PBF's shared asset pack, one per nation the API can send.
import type { AssetConfig } from '../../../core/config/gameConfig.ts';
import { type Nation, NATIONS } from '../api/types.ts';

/** The alias of a nation's flag (the screen looks the path up with assetSrc). */
export const flagAlias = (nation: Nation) => `flag-${nation}`;

export const assetConfig = {
  assets: NATIONS.map((n) => ({ alias: flagAlias(n), src: `common/images/countryIcons/${n}Icon.svg` })),
} satisfies AssetConfig;
