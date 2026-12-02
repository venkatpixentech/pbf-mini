// The game's two font roles as CSS font stacks, shared by React (CSS --font-display / --font-body) and Pixi text
// (pixi/theme.ts FONTS). The families come from the game's config/GameConfig.ts (fonts.display, fonts.body) and are
// set once at startup (core/boot/fonts.ts installFonts); until then the PBF defaults apply. Plain TypeScript, no DOM,
// so it also runs in Node.

export type FontRole = 'display' | 'body';

// what the browser uses while a face is loading or when it fails: a close web-safe match, then the system font
const FALLBACK: Record<FontRole, string> = {
  display: 'Figtree, system-ui, sans-serif',
  body: 'Mulish, system-ui, sans-serif',
};

const families: Record<FontRole, string> = { display: 'Degular', body: 'Avenir Next' };

/** Sets the game's display and body families (called once by installFonts). */
export function setFontFamilies(display: string, body: string): void {
  families.display = display;
  families.body = body;
}

/** A CSS font-family value for a role: the game's family, then the fallbacks. */
export const fontStack = (role: FontRole): string => `"${families[role]}", ${FALLBACK[role]}`;
