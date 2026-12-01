// PBF fonts and the desktop background, served from public/assets/common like every other asset. The build does not
// process public files, so CSS cannot reference them by a path that survives any deployment folder; this registers
// them through assetUrl() instead (base-relative, content-hashed). Weights: Degular 900/700, Avenir Next 400/600/800.
// The four first-screen faces are preloaded by the startup-hints plugin in vite.config.ts; Demi loads on first use.
import { assetUrl } from 'core/boot/assetUrl';

const FACES: Array<[family: string, file: string, weight: number]> = [
  ['Degular', 'Degular-Black', 900],
  ['Degular', 'Degular-Bold', 700],
  ['Avenir Next', 'AvenirNextLTPro-Regular', 400],
  ['Avenir Next', 'AvenirNextLTPro-Demi', 600],
  ['Avenir Next', 'AvenirNextLTPro-Bold', 800],
];

export const fontPath = (file: string) => `common/fonts/${file}.woff2`;
export const FIRST_SCREEN_FONTS = ['Degular-Black', 'Degular-Bold', 'AvenirNextLTPro-Regular', 'AvenirNextLTPro-Bold'];

export function installFonts(): void {
  const style = document.createElement('style');
  style.textContent = FACES.map(
    ([family, file, weight]) =>
      `@font-face{font-family:'${family}';src:url('${assetUrl(fontPath(file))}') format('woff2');font-weight:${weight};font-display:swap}`,
  ).join('');
  document.head.appendChild(style);
  // desktop background (only requested where styles.css uses it: wider than 768 px, after pbf:playable). A url() in a
  // custom property resolves against the stylesheet, not the page, so it must be absolute.
  const bg = new URL(assetUrl('common/images/desktopBg.png'), document.baseURI).href;
  document.documentElement.style.setProperty('--pbf-desktop-bg', `url('${bg}')`);
}
