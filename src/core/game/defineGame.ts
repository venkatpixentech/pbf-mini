import type { ComponentType } from 'react';

import type { LaunchParams } from 'core/boot/launchParams';
import type { QueueOptions } from 'core/boot/loadQueue';
import type { DictionaryLoader } from 'core/i18n';

/** Session fields every game backend returns from init (the PBF Init core subset, docs/09-BACKEND-INTEGRATION.md). */
export type CoreInit = { balance: number; currency: string; stakes: number[] };

export type GameScreenProps<Api, Init> = { api: Api; init: Init; launch: LaunchParams };

/** An asset the first screen needs: a unique alias and a path relative to the assets root. Renderer-neutral. */
export type PreloadAsset = { alias: string; src: string };

/**
 * How a game's renderer joins the boot. The core never imports a renderer: a game that draws its first screen
 * with one supplies these hooks, and each hook loads the renderer through import() so it stays out of the boot
 * bundle. A plain React game supplies none.
 */
export type RendererStartup = {
  /** Loads `preload` during boot; reports progress through `options.onProgress`, rejects on failure. */
  preload?(assets: PreloadAsset[], options: QueueOptions): Promise<void>;
  /** Early renderer preparation while the network is busy. Its failure never fails the boot. */
  warmup?(): Promise<void>;
  /** The loading overlay stays until the critical scene reports its first frame (core/boot/startup.ts). */
  awaitCriticalScene?: boolean;
};

/** What a game supplies. The core boots it, the game renders it. */
export type GameDefinition<Api extends { init(): Promise<Init> }, Init extends CoreInit> = {
  id: string;
  title: string;
  /**
   * What the first screen renders with, for game selection and tooling. 'pixi' games also supply `startup`
   * (`pixiStartup` from pixi/startup); 'dom' games are plain React and supply none.
   */
  renderer: 'pixi' | 'dom';
  /** Renderer hooks the boot runs; omitted for a plain React game. */
  startup?: RendererStartup;
  /**
   * The game's own translation dictionaries, one dynamic import per language (how translations work: src/core/i18n/index.ts):
   * `{ en: () => import('./i18n/en') }`. Must include `en`, the fallback. Only the selected language is loaded.
   */
  translations?: { en: DictionaryLoader } & Record<string, DictionaryLoader>;
  /** Assets the first screen needs, loaded during boot by `startup.preload`. Everything else loads on demand. */
  preload: PreloadAsset[];
  createApi(launch: LaunchParams): Api;
  /**
   * The game screen, as a dynamic import, e.g. `() => import('./MyScreen').then((m) => m.MyScreen)`.
   * The boot starts it at the same time as the session call and asset loading, so screen code (and Pixi,
   * for a Pixi game) downloads in parallel instead of delaying the loader.
   */
  loadScreen(): Promise<ComponentType<GameScreenProps<Api, Init>>>;
};

/** Identity helper that keeps the game's own Api and Init types. */
export const defineGame = <Api extends { init(): Promise<Init> }, Init extends CoreInit>(
  def: GameDefinition<Api, Init>,
) => def;
