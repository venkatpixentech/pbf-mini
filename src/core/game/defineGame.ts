import type { ComponentType } from 'react';

import type { LaunchParams } from 'core/boot/launchParams';
import type { QueueOptions } from 'core/boot/loadQueue';

/** Session fields every backend returns from init (see docs/09). */
export type CoreInit = { balance: number; currency: string; stakes: number[] };

export type GameScreenProps<Api, Init> = { api: Api; init: Init; launch: LaunchParams };

/** `gameText`: the game has its own text in public/assets/<id>/locale/. */
export type GameTranslations = { languages: readonly string[]; gameText: boolean };

/** `file` is relative to the assets root. */
export type FontFaceDecl = {
  family: string;
  file: string;
  weight: number;
  /** Preloaded by the build and briefly awaited by the boot (never fatal). */
  firstScreen?: boolean;
};

/** `display` and `body` become --font-display / --font-body and the Pixi theme's fonts. */
export type GameFonts = { display: string; body: string; faces: readonly FontFaceDecl[] };

export type PreloadAsset = { alias: string; src: string };

/** Each hook loads its renderer through import() so the core boot bundle never includes one. */
export type RendererStartup = {
  /** Rejects on failure. */
  preload?(assets: PreloadAsset[], options: QueueOptions): Promise<void>;
  /** Runs while the network is busy; its failure never fails the boot. */
  warmup?(): Promise<void>;
  /** Keep the loading overlay until the critical scene draws its first frame. */
  awaitCriticalScene?: boolean;
};

export type GameDefinition<Api extends { init(): Promise<Init> }, Init extends CoreInit> = {
  id: string;
  title: string;
  /** 'pixi' games also supply `startup`; 'dom' games are plain React. */
  renderer: 'pixi' | 'dom';
  startup?: RendererStartup;
  /** Only the selected language is fetched. */
  translations: GameTranslations;
  fonts: GameFonts;
  /** Only what the first screen needs; everything else loads on demand. */
  preload: PreloadAsset[];
  createApi(launch: LaunchParams): Api;
  /** A dynamic import, started in parallel with the session call so screen code does not delay the loader. */
  loadScreen(): Promise<ComponentType<GameScreenProps<Api, Init>>>;
};

/** Identity helper that keeps the game's own Api and Init types. */
export const defineGame = <Api extends { init(): Promise<Init> }, Init extends CoreInit>(
  def: GameDefinition<Api, Init>,
) => def;
