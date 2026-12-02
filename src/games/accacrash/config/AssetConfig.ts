// Acca Crash: every local file the game loads. Its fonts; the curve is drawn from code, so the scene needs no files;
// the scorer cards (React) show a country flag from PBF's shared asset pack, one per nation the API can send.
import type { AssetConfig } from '../../../core/config/gameConfig.ts';
import { type Nation, NATIONS } from '../api/types.ts';

/** The alias of a nation's flag (the screen looks the path up with assetSrc). */
export const flagAlias = (nation: Nation) => `flag-${nation}`;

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
    ...NATIONS.map((n) => ({ alias: flagAlias(n), src: `common/images/countryIcons/${n}Icon.svg` })),
  ],
} satisfies AssetConfig;
