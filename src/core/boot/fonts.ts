// Registers a game's fonts at runtime: the build does not process public files, so static CSS cannot
// reference them by a path that survives any deployment folder; assetUrl() can.
import { assetUrl } from 'core/boot/assetUrl';
import type { GameFonts } from 'core/game/defineGame';

import { fontStack, setFontFamilies } from './fontStack';

/** Also points the display and body roles (CSS and Pixi) at the game's families. */
export function installFonts(fonts: GameFonts): void {
  const style = document.createElement('style');
  style.textContent = fonts.faces
    .map(
      (f) =>
        `@font-face{font-family:'${f.family}';src:url('${assetUrl(f.file)}') format('woff2');font-weight:${f.weight};font-display:swap}`,
    )
    .join('');
  document.head.appendChild(style);
  setFontFamilies(fonts.display, fonts.body);
  document.documentElement.style.setProperty('--font-display', fontStack('display'));
  document.documentElement.style.setProperty('--font-body', fontStack('body'));
}

/** As `document.fonts.load()` descriptors, e.g. `900 20px "Degular"`. */
export const firstScreenFonts = (fonts: GameFonts): string[] =>
  fonts.faces.filter((f) => f.firstScreen).map((f) => `${f.weight} 20px "${f.family}"`);
