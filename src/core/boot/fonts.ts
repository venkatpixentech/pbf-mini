// Registers the fonts a game declares in its config/GameConfig.ts (fonts). The files live in public/assets (shared ones
// in common/fonts/, a game's own under <id>/). The build does not process public files, so CSS cannot reference them
// by a path that survives any deployment folder; this registers them through assetUrl() instead (base-relative,
// content-hashed). The faces marked firstScreen are preloaded by the startup-hints plugin (vite.config.ts) and waited
// for by GameBoot; the rest load on first use.
import { assetUrl } from 'core/boot/assetUrl';
import type { GameFonts } from 'core/game/defineGame';

import { fontStack, setFontFamilies } from './fontStack';

/** Adds an @font-face for every face, and points the display and body roles (CSS and Pixi) at the game's families. */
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

/** The faces the first screen needs, as `document.fonts.load()` descriptors (e.g. `900 20px "Degular"`). */
export const firstScreenFonts = (fonts: GameFonts): string[] =>
  fonts.faces.filter((f) => f.firstScreen).map((f) => `${f.weight} 20px "${f.family}"`);
