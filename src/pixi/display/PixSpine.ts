// A Spine view driven by the stage ticker. Adapted from the legacy PixSpine.ts.
// Built by async `create` because the Spine runtime is lazy-loaded; never import @pixi/spine-pixi statically.
import { Container, type DestroyOptions, type Ticker } from 'pixi.js';
import type { AnimationStateListener, Event as SpineEvent, Spine, Skin, TrackEntry } from '@pixi/spine-pixi';

import { trackGroup } from './AnimationServiceProxy';
import type { StageHost } from '../stage/scene';
import type { SpinePlaceConfig, SpineViewConfig } from '../config/viewConfig';
import {
  fitPlacement,
  missingAnimationMessage,
  missingSkinMessage,
  resolveStartTime,
  spineAliases,
} from './PixSpineStep';
import { loadSpineRuntime, type SpineRuntime } from './SpineRuntime';

export type SpineEventType = 'start' | 'interrupt' | 'end' | 'dispose' | 'complete' | 'event';
export type SpineEventInfo = {
  type: SpineEventType;
  track: number;
  animation: string;
  /** Type 'event' only. */
  name?: string;
};

export type PlayOptions = {
  /** Default 0. */
  track?: number;
  loop?: boolean;
  /** Seconds. Default: the view's `mixes` pair, else its `defaultMix`. */
  mix?: number;
  /** 0 holds the first pose. Default 1. */
  timeScale?: number;
  /** Spine fires no 'event' callbacks in reverse; `complete` still fires. */
  reverse?: boolean;
  /** Seconds along the playback direction (0 is the last pose when reversed). */
  startAt?: 'first' | 'last' | number;
  /** Play after the track's current animation instead of replacing it. */
  queue?: boolean;
  /** Seconds after the previous animation ends (queue only). */
  delay?: number;
};

export type LegacyPlayOptions = { state?: string; loop?: boolean; stopAtFirst?: boolean; trackIndex?: number };

export type PixSpineConfig = SpineViewConfig & { skeleton: string; atlas: string };

export class PixSpine extends Container {
  protected configData: PixSpineConfig;
  protected anchor: { x: number; y: number };
  private spineAnim: Spine;
  private speed = 1;
  private readonly runtime: SpineRuntime;
  private readonly spineListeners = new Set<AnimationStateListener>();
  private readonly cleanups: Array<() => void> = [];
  private lastState: string | undefined;
  private held = false;

  /** The stage must already hold the asset (PixiStage `spine`). */
  static async create(host: StageHost, view: SpineViewConfig): Promise<PixSpine> {
    const runtime = await loadSpineRuntime();
    return new PixSpine(runtime, host, view);
  }

  private constructor(runtime: SpineRuntime, host: StageHost, configData: SpineViewConfig) {
    super();
    this.runtime = runtime;
    this.configData = { ...configData, ...spineAliases(configData.asset) };
    this.spineAnim = runtime.Spine.from({ skeleton: this.configData.skeleton, atlas: this.configData.atlas });
    this.spineAnim.autoUpdate = false; // auto update uses Ticker.shared, which ignores stage pause
    this.addChild(this.spineAnim);
    this.anchor = { x: 0.5, y: 0.5 };

    const data = this.spineAnim.state.data;
    data.defaultMix = this.configData.defaultMix ?? 0;
    for (const m of this.configData.mixes ?? []) data.setMix(m.from, m.to, m.duration);

    const tick = (t: Ticker) => {
      if (this.held || this.destroyed) return;
      this.spineAnim.update((Math.min(t.deltaMS, 100) / 1000) * this.speed);
    };
    host.app.ticker.add(tick);
    this.cleanups.push(() => host.app.ticker.remove(tick));
    // destroyed with the stage even if the scene forgets
    const group = trackGroup(host.track);
    const destroyWithStage = () => this.destroy();
    group.add(destroyWithStage);
    this.cleanups.push(() => group.delete(destroyWithStage));

    if (this.configData.skin) this.setSkin(this.configData.skin);
    if (this.configData.defaultState) this.play(this.configData.defaultState, { loop: this.configData.loop });
    else this.spineAnim.update(0);
    if (this.configData.place) this.place(this.configData.place);
  }

  public setAnimationSpeed(num: number): void {
    this.speed = num;
  }

  /** Several skins are combined; later names win. */
  setSkin(name: string | string[]): void {
    this.assertAlive();
    const data = this.spineAnim.skeleton.data;
    const found = (typeof name === 'string' ? [name] : name).map((n) => {
      const s = data.findSkin(n);
      if (!s)
        throw new Error(
          missingSkinMessage(
            n,
            data.skins.map((x) => x.name),
          ),
        );
      return s;
    });
    if (found.length === 1) this.spineAnim.skeleton.setSkin(found[0]);
    else {
      const combined: Skin = new this.runtime.Skin('combined');
      for (const s of found) combined.addSkin(s);
      this.spineAnim.skeleton.setSkin(combined);
    }
    this.spineAnim.skeleton.setSlotsToSetupPose();
    this.spineAnim.update(0);
  }

  /** Legacy addEventListener, renamed because Container owns that name. Returns the unsubscribe. */
  addSpineListener(
    event: 'complete' | 'event',
    callback: (arg: TrackEntry | SpineEvent, self: PixSpine) => void,
  ): () => void {
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const that: PixSpine = this;
    if (event === 'complete') {
      return this.subscribe({
        complete: function (entry) {
          if (!that.destroyed) callback(entry, that);
        },
      });
    }
    return this.subscribe({
      event: function (entry, event) {
        if (!that.destroyed) callback(event, that);
      },
    });
  }

  /** `name` filters 'event' by animation event name. Returns the unsubscribe. */
  listen(type: SpineEventType, callback: (info: SpineEventInfo) => void, name?: string): () => void {
    const handler = (entry: TrackEntry, event?: SpineEvent) => {
      if (this.destroyed) return;
      if (type === 'event' && name !== undefined && event?.data.name !== name) return;
      callback({ type, track: entry.trackIndex, animation: entry.animation?.name ?? '', name: event?.data.name });
    };
    return this.subscribe({ [type]: handler } as AnimationStateListener);
  }

  /** Legacy spelling kept. */
  removeEventListners() {
    for (const listener of this.spineListeners) this.spineAnim.state.removeListener(listener);
    this.spineListeners.clear();
  }

  private subscribe(listener: AnimationStateListener): () => void {
    this.spineAnim.state.addListener(listener);
    this.spineListeners.add(listener);
    return () => {
      this.spineAnim.state.removeListener(listener);
      this.spineListeners.delete(listener);
    };
  }

  play(state: string, options: PlayOptions = {}): TrackEntry {
    this.assertAlive();
    const names = this.spineAnim.skeleton.data.animations.map((a) => a.name);
    if (!names.includes(state)) throw new Error(missingAnimationMessage(state, names));
    const track = options.track ?? 0;
    const animations = this.spineAnim.state;
    const entry = options.queue
      ? animations.addAnimation(track, state, !!options.loop, options.delay ?? 0)
      : animations.setAnimation(track, state, !!options.loop);
    if (options.mix !== undefined) entry.mixDuration = options.mix;
    entry.timeScale = options.timeScale ?? 1;
    entry.reverse = !!options.reverse;
    const at = resolveStartTime(options.startAt, entry.animationStart, entry.animationEnd);
    if (at !== undefined) entry.trackTime = at;
    this.lastState = state;
    this.held = false;
    if (!options.queue) this.spineAnim.update(0); // marks the pose dirty so it renders even while held
    return entry;
  }

  reset(): void {
    this.assertAlive();
    this.spineAnim.state.clearTracks();
    this.spineAnim.skeleton.setToSetupPose();
    this.held = false;
    this.spineAnim.update(0);
  }

  clearTrack(track: number): void {
    this.assertAlive();
    this.spineAnim.state.clearTrack(track);
  }

  /** `mix` in seconds. */
  setEmptyAnimation(track = 0, mix = 0): void {
    this.assertAlive();
    this.spineAnim.state.setEmptyAnimation(track, mix);
  }

  public prepareAnimation(options: LegacyPlayOptions = {}) {
    return this.playAnimation({ ...options, stopAtFirst: true });
  }

  /** Resets to the setup pose first. `stopAtFirst` holds the first pose. */
  public playAnimation(options: LegacyPlayOptions = {}) {
    const state = options.state ?? this.configData.defaultState;
    if (!state) throw new Error('PixSpine.playAnimation: no state given and the view has no defaultState');
    this.reset();
    return this.play(state, {
      track: options.trackIndex ?? 0,
      loop: options.loop,
      timeScale: options.stopAtFirst ? 0 : 1,
      startAt: options.stopAtFirst ? 'first' : undefined,
    });
  }

  /** Defaults to the last played animation. */
  public playReverseAnimation(state?: string, options: Omit<PlayOptions, 'reverse'> = {}) {
    const name = state ?? this.lastState ?? this.configData.defaultState;
    if (!name) throw new Error('PixSpine.playReverseAnimation: no animation to reverse yet; pass its name');
    return this.play(name, { ...options, reverse: true });
  }

  /** Holds the current pose and drops the queue; a later play resumes. */
  stopAnimation() {
    this.assertAlive();
    for (const entry of this.spineAnim.state.tracks) if (entry) this.spineAnim.state.clearNext(entry);
    this.held = true;
  }

  setAttachment(slot: string, attachment: string | null): void {
    this.assertAlive();
    this.spineAnim.skeleton.setAttachment(slot, attachment as string); // the runtime accepts null to clear
    this.spineAnim.update(0);
  }

  /** The object follows the slot's bone until `detach` or destroy. */
  attach(slot: string, object: Container): void {
    this.assertAlive();
    this.spineAnim.addSlotObject(slot, object);
  }

  detach(slotOrObject: string | Container): void {
    this.spineAnim.removeSlotObject(slotOrObject);
  }

  /** `fit` uses the bounds of the current pose, so call it once that pose is showing. */
  place(p: SpinePlaceConfig): void {
    this.assertAlive();
    let scale = p.scale ?? 1;
    let pivot = p.pivot ?? { x: 0, y: 0 };
    if (p.fit) {
      const b = this.spineAnim.getLocalBounds();
      const fitted = fitPlacement({ x: b.x, y: b.y, width: b.width, height: b.height }, p.fit);
      scale *= fitted.scale;
      pivot = fitted.pivot;
    }
    this.pivot.set(pivot.x, pivot.y);
    this.scale.set(scale * (p.flipX ? -1 : 1), scale * (p.flipY ? -1 : 1));
    this.position.set(p.x ?? 0, p.y ?? 0);
  }

  override destroy(options?: DestroyOptions): void {
    if (this.destroyed) return;
    this.removeEventListners();
    this.cleanups.splice(0).forEach((cleanup) => cleanup());
    super.destroy(options ?? { children: true }); // destroys the Spine object; textures belong to SpineAssets
  }

  private assertAlive() {
    if (this.destroyed) throw new Error('PixSpine is destroyed');
  }
  public getWidth(): number {
    if (this.configData.boundingBox) {
      return this.configData.boundingBox.width;
    } else {
      return this.width;
    }
  }
  public getHeight(): number {
    if (this.configData.boundingBox) {
      return this.configData.boundingBox.height;
    } else {
      return this.height;
    }
  }
}
