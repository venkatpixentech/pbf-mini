import type { Application, Container } from 'pixi.js';

import type { PreloadAsset } from 'core/game/defineGame';

/** Blocked while paused, hidden or the WebGL context is lost: whenever the ticker stops. */
export type StageInput = {
  readonly blocked: boolean;
  /** Returns the unsubscribe. */
  onBlockedChange(listener: (blocked: boolean) => void): () => void;
};

/** Everything a scene may use. Scenes never import React, stores, services or Apollo. */
export interface SceneContext<E> {
  app: Application;
  root: Container;
  /** The only way out of a scene. */
  emit(event: E): void;
  /** PixiStage runs every cleanup on unmount. */
  track(dispose: () => void): void;
  input: StageInput;
}

/** What helpers such as tweens need; any scene's context fits. */
export type StageHost = Pick<SceneContext<never>, 'app' | 'root' | 'track'>;

export type InteractionHost = Pick<SceneContext<never>, 'app' | 'root' | 'track' | 'input'>;

/** Driven by props, reports through typed events. */
export interface PixiScene<P, E> {
  init(ctx: SceneContext<E>, props: P): void | Promise<void>;
  update(props: P): void;
  resize(width: number, height: number): void;
  destroy(): void;
}

export type SceneFactory<P, E> = () => PixiScene<P, E>;

/** The core's renderer-neutral preload shape. */
export type StageAsset = PreloadAsset;
