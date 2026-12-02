// The five config files every game keeps in src/games/<id>/config/ (docs/03-GAME-DEVELOPMENT-GUIDE.md):
//
//   GameConfig.ts       gameConfig        id, title, version, renderer, translations and game settings
//   AssetConfig.ts      assetConfig       every file the game loads (fonts, images, atlases), game-owned or shared;
//                                         the game takes its assets from here by alias. `fonts` names the display and
//                                         body families; `preload` marks what the first screen needs
//   SoundLoadConfig.ts  soundLoadConfig   sound files and playback mappings (core/audio/SoundConfig.ts); a silent
//                                         game declares an empty list
//   StatesConfig.ts     statesConfig      the client phases the screen shows and the moves between them
//   UIConfig.ts         uiConfig          what the React screen reads: play-area size, the sections it shows,
//                                         display timings and storage keys
//
// These are the source of truth for the settings a game uses. They never decide outcomes or balances: the game's
// (mock) API does. Plain TypeScript with relative imports and no browser objects, so the files and their
// validators run in Node (npm run check, and the build's asset check).
import { type SoundGameConfig, validateSoundConfig } from '../audio/SoundConfig.ts';
import type { GameFonts, GameTranslations, PreloadAsset } from '../game/defineGame.ts';
import { LANGUAGE_CODE } from '../translations/dictionary.ts';
import type { PhaseDef } from '../services/RoundEngine.ts';

export type { SoundGameConfig as SoundLoadConfig };

/** The renderer the first screen draws with: 'dom' is plain React (src/core only); 'pixi' also uses src/pixi. */
export type Renderer = 'dom' | 'pixi';

export type GameConfig = {
  /** The game's folder name under src/games. */
  id: string;
  title: string;
  /** The game's own version (semver), independent of the framework's package.json version. */
  version: string;
  renderer: Renderer;
  /** Languages the game supports (English always) and whether it has its own text (public/assets/<id>/locale/). */
  translations: GameTranslations;
  /** Game settings the screens share (e.g. how many rounds a game has). Never outcomes, prices or balances. */
  settings: Readonly<Record<string, unknown>>;
};

/**
 * A local file the game loads (font, image, atlas, ...), relative to the assets root: `<id>/...` (its own) or
 * `common/...` (shared). The game's code takes every asset from AssetConfig by its alias.
 */
export type AssetDecl = PreloadAsset & {
  /** A font face: its family and weight (the file is a .woff2). */
  font?: readonly [family: string, weight: number];
  /**
   * The first screen needs it, so it is loaded during boot: a font is preloaded and briefly waited for; an image or
   * atlas (Pixi games) is loaded before the first scene draws.
   */
  preload?: boolean;
};

export type AssetConfig = {
  /** Which font family is used for titles and numbers (display) and for everything else (body). */
  fonts: { display: string; body: string };
  /** Every file the game loads. */
  assets: readonly AssetDecl[];
};

/** A client state and the states the screen may move to from it. */
export type StateDef<S extends string> = { next: readonly S[] };
export type StatesConfig<S extends string = string> = { initial: S; states: Readonly<Record<S, StateDef<S>>> };

export type UIConfig = {
  layout: {
    /** Smallest height, in px, the playable unit (header, stage, controls) is given (--pbf-play-min). */
    playMin: number;
  };
  /** Optional sections of the screen and whether this game shows them. */
  sections: Readonly<Record<string, boolean>>;
  /** Display timings in milliseconds (animation lengths, polling, minimum on-screen times). */
  timing?: Readonly<Record<string, number>>;
  /** Browser storage keys the screen uses (bump the suffix to show a one-time screen again). */
  storage?: Readonly<Record<string, string>>;
  /** Other display settings the screen reads. */
  display?: Readonly<Record<string, number | string | boolean | readonly (number | string)[]>>;
};

/** Keeps the literal state names of a states config (so the screen gets a union type). */
export const defineStates = <S extends string>(c: StatesConfig<S>): StatesConfig<S> => c;

// ---- validators: each throws for a config that can never work ----

export function validateGameConfig(c: GameConfig, folder?: string): void {
  const at = `GameConfig${folder ? ` (${folder})` : ''}`;
  if (!/^[a-z][a-z0-9]*$/.test(c.id)) throw new Error(`${at}: id must be lowercase letters and digits`);
  if (folder !== undefined && c.id !== folder) throw new Error(`${at}: id "${c.id}" does not match the folder`);
  if (!c.title.trim()) throw new Error(`${at}: title is required`);
  if (!/^\d+\.\d+\.\d+$/.test(c.version)) throw new Error(`${at}: version must be semver, e.g. 0.1.0`);
  if (c.renderer !== 'dom' && c.renderer !== 'pixi') throw new Error(`${at}: renderer must be 'dom' or 'pixi'`);
  if (!c.settings || typeof c.settings !== 'object') throw new Error(`${at}: settings must be an object`);
  const langs = c.translations?.languages ?? [];
  if (!langs.includes('en')) throw new Error(`${at}: translations.languages must include 'en' (the fallback)`);
  for (const l of langs)
    if (!LANGUAGE_CODE.test(l) || l === 'xx')
      throw new Error(
        `${at}: translations.languages: "${l}" is not a language code (2 or 3 lowercase letters; xx is the test pseudo-language)`,
      );
  if (new Set(langs).size !== langs.length) throw new Error(`${at}: translations.languages lists a language twice`);
  if (typeof c.translations.gameText !== 'boolean')
    throw new Error(`${at}: translations.gameText must be true or false`);
}

/** `gameId` limits game-owned paths to the game's own folder (another game's files are never loaded). */
export function validateAssetConfig(c: AssetConfig, renderer: Renderer, gameId?: string): void {
  const aliases = new Set<string>();
  const faces = new Set<string>();
  const families = new Set<string>();
  for (const a of c.assets) {
    const at = `AssetConfig.${a.alias || '(no alias)'}`;
    if (!a.alias) throw new Error(`${at}: alias is required`);
    if (aliases.has(a.alias)) throw new Error(`${at}: duplicate alias`);
    aliases.add(a.alias);
    if (!a.src || a.src.startsWith('/') || a.src.split('/').includes('..') || /^[a-z]+:/i.test(a.src))
      throw new Error(`${at}: src must be a path under the assets root, e.g. common/icon/x.svg`);
    const root = a.src.split('/')[0];
    if (gameId !== undefined && root !== 'common' && root !== gameId)
      throw new Error(`${at}: src must be under common/ or ${gameId}/`);
    if (a.font) {
      const [family, weight] = a.font;
      if (!family?.trim()) throw new Error(`${at}: font family is required`);
      if (!(Number.isInteger(weight) && weight >= 100 && weight <= 900 && weight % 100 === 0))
        throw new Error(`${at}: font weight must be 100, 200, ... 900`);
      if (!/\.woff2$/.test(a.src)) throw new Error(`${at}: a font must be a .woff2 file`);
      if (faces.has(`${family}/${weight}`)) throw new Error(`${at}: font ${family} ${weight} is declared twice`);
      faces.add(`${family}/${weight}`);
      families.add(family);
    } else if (a.preload && renderer !== 'pixi')
      throw new Error(`${at}: preloading an image is for Pixi games (a React screen loads its images itself)`);
  }
  if (!families.size) throw new Error('AssetConfig: declare at least one font (an asset with `font`)');
  for (const role of ['display', 'body'] as const)
    if (!families.has(c.fonts?.[role]))
      throw new Error(`AssetConfig: fonts.${role} "${c.fonts?.[role]}" is not the family of a declared font`);
}

export function validateStatesConfig<S extends string>(c: StatesConfig<S>): void {
  const names = Object.keys(c.states) as S[];
  if (!names.length) throw new Error('StatesConfig: at least one state is required');
  if (!names.includes(c.initial)) throw new Error(`StatesConfig: initial "${c.initial}" is not a state`);
  for (const s of names) {
    const next = c.states[s].next;
    if (!next.length) throw new Error(`StatesConfig.${s}: next must name at least one state`);
    for (const n of next) if (!names.includes(n)) throw new Error(`StatesConfig.${s}: next "${n}" is not a state`);
    if (new Set(next).size !== next.length) throw new Error(`StatesConfig.${s}: duplicate next state`);
  }
  // every state can be reached from the initial one
  const seen = new Set<S>([c.initial]);
  const queue: S[] = [c.initial];
  while (queue.length) {
    for (const n of c.states[queue.shift() as S].next) {
      if (seen.has(n)) continue;
      seen.add(n);
      queue.push(n);
    }
  }
  const unreachable = names.filter((s) => !seen.has(s));
  if (unreachable.length) throw new Error(`StatesConfig: unreachable from "${c.initial}": ${unreachable.join(', ')}`);
}

export function validateUIConfig(c: UIConfig): void {
  const min = c.layout?.playMin;
  if (!Number.isInteger(min) || min < 200 || min > 1200)
    throw new Error('UIConfig.layout.playMin must be a whole number of px between 200 and 1200');
  for (const [k, v] of Object.entries(c.sections ?? {}))
    if (typeof v !== 'boolean') throw new Error(`UIConfig.sections.${k} must be true or false`);
  for (const [k, v] of Object.entries(c.timing ?? {}))
    if (!(Number.isFinite(v) && v >= 0)) throw new Error(`UIConfig.timing.${k} must be 0 or more milliseconds`);
  for (const [k, v] of Object.entries(c.storage ?? {})) if (!v) throw new Error(`UIConfig.storage.${k} must be a key`);
}

// ---- helpers the games use ----

/** The images and atlases the boot preloads for the first scene (Pixi games): the non-font assets marked preload. */
export const preloadAssets = (c: AssetConfig): PreloadAsset[] =>
  c.assets.filter((a) => a.preload && !a.font).map(({ alias, src }) => ({ alias, src }));

/** The game's fonts for the boot: the display/body families and every font asset (preload ones are the first screen's). */
export const gameFonts = (c: AssetConfig): GameFonts => ({
  display: c.fonts.display,
  body: c.fonts.body,
  faces: c.assets.flatMap((a) =>
    a.font ? [{ family: a.font[0], weight: a.font[1], file: a.src, firstScreen: !!a.preload }] : [],
  ),
});

/** The path of a declared asset; throws for an undeclared alias, so a screen only loads what the config declares. */
export function assetSrc(c: AssetConfig, alias: string): string {
  const found = c.assets.find((a) => a.alias === alias);
  if (!found) throw new Error(`AssetConfig: "${alias}" is not declared`);
  return found.src;
}

/** Whether the screen may move from one state to another. */
export const canMove = <S extends string>(c: StatesConfig<S>, from: S, to: S): boolean =>
  c.states[from].next.includes(to);

/** RoundEngine phases from a linear states config; throws when a state has more than one next state. */
export function roundPhases<S extends string>(c: StatesConfig<S>): Record<S, PhaseDef<S>> {
  const out = {} as Record<S, PhaseDef<S>>;
  for (const s of Object.keys(c.states) as S[]) {
    const next = c.states[s].next;
    if (next.length !== 1) throw new Error(`StatesConfig.${s}: a round engine needs exactly one next state`);
    out[s] = { next: next[0] };
  }
  return out;
}

/** Validates all five configs of one game together (npm run check, and the build). */
export function validateGameConfigs(
  folder: string,
  c: {
    gameConfig: GameConfig;
    assetConfig: AssetConfig;
    soundLoadConfig: SoundGameConfig;
    statesConfig: StatesConfig;
    uiConfig: UIConfig;
  },
): void {
  validateGameConfig(c.gameConfig, folder);
  validateAssetConfig(c.assetConfig, c.gameConfig.renderer, folder);
  validateSoundConfig(c.soundLoadConfig, `SoundLoadConfig (${folder})`);
  if (!c.soundLoadConfig.soundPath.startsWith(`${folder}/`))
    throw new Error(`SoundLoadConfig (${folder}): soundPath must be under ${folder}/`);
  validateStatesConfig(c.statesConfig);
  validateUIConfig(c.uiConfig);
}
