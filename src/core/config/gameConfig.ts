// Types, validators and helpers for the five config files in src/games/<id>/config/ (see docs/03).
// Config never decides outcomes or balances; no browser objects so the validators run in Node.
import { type SoundGameConfig, validateSoundConfig } from '../audio/SoundConfig.ts';
import type { GameFonts, GameTranslations, PreloadAsset } from '../game/defineGame.ts';
import { LANGUAGE_CODE } from '../translations/dictionary.ts';
import type { PhaseDef } from '../services/RoundEngine.ts';

export type { SoundGameConfig as SoundLoadConfig };

/** The renderer the first screen draws with: 'dom' is plain React (src/core only); 'pixi' also uses src/pixi. */
export type Renderer = 'dom' | 'pixi';

export type GameConfig = {
  /** Folder name under src/games. */
  id: string;
  title: string;
  /** The game's own semver, independent of the framework version. */
  version: string;
  renderer: Renderer;
  translations: GameTranslations;
  /** Never outcomes, prices or balances. */
  settings: Readonly<Record<string, unknown>>;
};

/** A file under the assets root: `<id>/...` (the game's own) or `common/...` (shared). */
export type AssetDecl = PreloadAsset & {
  /** The file must be a .woff2. */
  font?: readonly [family: string, weight: number];
  /** Loaded during boot because the first screen needs it. */
  preload?: boolean;
};

export type AssetConfig = {
  /** Display: titles and numbers; body: everything else. */
  fonts: { display: string; body: string };
  assets: readonly AssetDecl[];
};

export type StateDef<S extends string> = { next: readonly S[] };
export type StatesConfig<S extends string = string> = { initial: S; states: Readonly<Record<S, StateDef<S>>> };

export type UIConfig = {
  layout: {
    /** Minimum px height of header, stage and controls (--pbf-play-min). */
    playMin: number;
  };
  sections: Readonly<Record<string, boolean>>;
  /** Milliseconds. */
  timing?: Readonly<Record<string, number>>;
  /** Bump a key's suffix to show a one-time screen again. */
  storage?: Readonly<Record<string, string>>;
  display?: Readonly<Record<string, number | string | boolean | readonly (number | string)[]>>;
};

/** Keeps the literal state names so the screen gets a union type. */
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

/** `gameId` limits game-owned paths to the game's own folder. */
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

/** Images and atlases the boot preloads for the first Pixi scene. */
export const preloadAssets = (c: AssetConfig): PreloadAsset[] =>
  c.assets.filter((a) => a.preload && !a.font).map(({ alias, src }) => ({ alias, src }));

export const gameFonts = (c: AssetConfig): GameFonts => ({
  display: c.fonts.display,
  body: c.fonts.body,
  faces: c.assets.flatMap((a) =>
    a.font ? [{ family: a.font[0], weight: a.font[1], file: a.src, firstScreen: !!a.preload }] : [],
  ),
});

/** Throws for an undeclared alias, so a screen only loads what the config declares. */
export function assetSrc(c: AssetConfig, alias: string): string {
  const found = c.assets.find((a) => a.alias === alias);
  if (!found) throw new Error(`AssetConfig: "${alias}" is not declared`);
  return found.src;
}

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

/** Used by npm run check and the build. */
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
