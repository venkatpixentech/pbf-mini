// Higher or Lower: every local file the game loads. All of them are drawn by the card scene on the first screen, so
// the boot preloads them (firstScene). The badge atlas is a game asset (cut from PBF's progressHub atlas: 28 KB
// instead of 150 KB); the flags and stat icons are PBF's shared asset pack.
import type { AssetConfig } from '../../../core/config/gameConfig.ts';
import { NATIONS } from '../pixi/config/cardReveal.config.ts';

export const assetConfig = {
  assets: [
    { alias: 'hlBadges', src: 'higherlower/images/badges.json', firstScene: true },
    ...NATIONS.map((n) => ({ alias: `flag-${n}`, src: `common/images/countryIcons/${n}Icon.svg`, firstScene: true })),
    { alias: 'statAttack', src: 'common/icon/attack.svg', firstScene: true },
    { alias: 'statCreativity', src: 'common/icon/creativity.svg', firstScene: true },
    { alias: 'statDefence', src: 'common/icon/defence.svg', firstScene: true },
  ],
} satisfies AssetConfig;
