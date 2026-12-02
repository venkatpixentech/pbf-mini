// The display and body font stacks shared by CSS and Pixi text; PBF defaults apply until installFonts runs.

export type FontRole = 'display' | 'body';

// used while a face is loading or if it fails
const FALLBACK: Record<FontRole, string> = {
  display: 'Figtree, system-ui, sans-serif',
  body: 'Mulish, system-ui, sans-serif',
};

const families: Record<FontRole, string> = { display: 'Degular', body: 'Avenir Next' };

export function setFontFamilies(display: string, body: string): void {
  families.display = display;
  families.body = body;
}

export const fontStack = (role: FontRole): string => `"${families[role]}", ${FALLBACK[role]}`;
