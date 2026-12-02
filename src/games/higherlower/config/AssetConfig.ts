// Every local file Higher or Lower loads; preload marks what the first screen needs.
// The badge atlas is cut from the PBF progressHub atlas (28 KB instead of 150 KB).
import type { AssetConfig } from '../../../core/config/gameConfig.ts';
import { NATIONS } from '../pixi/config/cardReveal.config.ts';

export const assetConfig = {
  // titles and numbers use display, everything else body (CSS and Pixi text follow both)
  fonts: { display: 'Degular', body: 'Avenir Next' },
  assets: [
    // fonts (display and body families above)
    { alias: 'degularBlack', src: 'common/fonts/Degular-Black.woff2', font: ['Degular', 900], preload: true },
    { alias: 'degularBold', src: 'common/fonts/Degular-Bold.woff2', font: ['Degular', 700], preload: true },
    {
      alias: 'avenirRegular',
      src: 'common/fonts/AvenirNextLTPro-Regular.woff2',
      font: ['Avenir Next', 400],
      preload: true,
    },
    { alias: 'avenirDemi', src: 'common/fonts/AvenirNextLTPro-Demi.woff2', font: ['Avenir Next', 600] },
    { alias: 'avenirBold', src: 'common/fonts/AvenirNextLTPro-Bold.woff2', font: ['Avenir Next', 800], preload: true },
    // images
    { alias: 'hlBadges', src: 'higherlower/images/badges.json', preload: true },
    ...NATIONS.map((n) => ({ alias: `flag-${n}`, src: `common/images/countryIcons/${n}Icon.svg`, preload: true })),
    { alias: 'statAttack', src: 'common/icon/attack.svg', preload: true },
    { alias: 'statCreativity', src: 'common/icon/creativity.svg', preload: true },
    { alias: 'statDefence', src: 'common/icon/defence.svg', preload: true },
  ],
} satisfies AssetConfig;
