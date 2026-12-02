import { type Container as ContainerType, Container, Text, type Ticker } from 'pixi.js';

import { ease, window01 } from 'pixi/AnimationServiceProxy';
import { buildElements } from 'pixi/buildView';
import type { PixiScene, SceneContext, StageAsset } from 'pixi/scene';
import { startBurst } from 'pixi/wrapper/PixParticleComp';

import { TIER_COLORS, type Tier } from '../config/tier';
import { preloadAssets } from 'core/config/gameConfig';

import { assetConfig } from '../../config/AssetConfig';
import { BACK, CARD, cardRevealConfig, FACE, NATIONS, type Nation, VS } from '../config/cardReveal.config';
import { higherLowerPixiConfig } from '../config/game.config';

export type { Nation, Tier };
export { NATIONS };
export type Card = {
  name: string;
  club: string;
  position: string;
  nation: Nation;
  ovr: number;
  attack: number;
  creativity: number;
  defence: number;
  tier: Tier;
};
/** `celebrate` is the id of a won round (one confetti burst per id) or null. */
export type CardRevealProps = { current: Card; next: Card | null; celebrate: string | null };
export type CardRevealEvent = { type: 'REVEAL_DONE'; ovr: number; tier: Tier };

/** Images marked preload in config/AssetConfig.ts (fonts are registered by the boot, not the stage). */
export const CARD_REVEAL_ASSETS: StageAsset[] = preloadAssets(assetConfig);

const { timings: T, layout } = cardRevealConfig;
const { width: W, height: H } = CARD;

/** Every part keeps its FACE config id so the reveal can animate it. */
const cardFace = (card: Card) =>
  buildElements(FACE, {
    ...card,
    face: TIER_COLORS[card.tier].face,
    rim: TIER_COLORS[card.tier].rim,
    // the tier label's translation key: tierGold, tierSilver, tierBronze
    tierKey: `tier${card.tier[0].toUpperCase()}${card.tier.slice(1)}`,
  });
const cardBack = () => buildElements(BACK);

/** Current card face up, next card face down; flips when `next` arrives, then emits REVEAL_DONE. */
export class CardRevealScene implements PixiScene<CardRevealProps, CardRevealEvent> {
  private ctx!: SceneContext<CardRevealEvent>;
  private left = new Container();
  private right = new Container();
  private vs = buildElements(VS);
  /** Built once and reused whenever the right slot goes face down. */
  private back = cardBack();
  private shown: CardRevealProps | null = null;
  /** Stops the reveal in progress; one reveal runs at a time. */
  private stopFlip: (() => void) | null = null;
  /** Win confetti in progress and the round it was started for. */
  private burst: { stop(): void } | null = null;
  private celebrated: string | null = null;
  private disposed = false;
  /** Card text resolution when cards scale above 1; null follows the canvas resolution. */
  private textResolution: number | null = null;

  init(ctx: SceneContext<CardRevealEvent>, props: CardRevealProps) {
    this.ctx = ctx;
    ctx.root.addChild(this.left, this.right, this.vs);
    ctx.track(() => this.cancelFlip()); // one disposer for every reveal this scene runs
    this.update(props);
  }

  update(props: CardRevealProps) {
    const prev = this.shown;
    this.shown = props;
    if (!prev || prev.current !== props.current) this.swap(this.left, cardFace(props.current));
    if (props.next && props.next !== prev?.next) {
      this.cancelFlip();
      this.flip(props.next);
    } else if (!props.next) {
      this.cancelFlip();
      this.showBack();
    }
    this.celebrate(props.celebrate);
  }

  /** One burst per won round; leaving the result ends it. */
  private celebrate(round: string | null) {
    if (round === this.celebrated) return;
    this.celebrated = round;
    this.burst?.stop();
    this.burst = round ? startBurst(this.ctx, higherLowerPixiConfig.effects.win) : null;
  }

  resize(width: number, height: number) {
    const scale = Math.min(layout.maxScale, width / (W * layout.fitWidth), height / (H * layout.fitHeight));
    this.left.scale.set(scale);
    this.right.scale.set(scale); // flip() animates scale.x relative to scale.y
    this.left.position.set(width / 2 - W * layout.gap * scale, height / 2);
    this.right.position.set(width / 2 + W * layout.gap * scale, height / 2);
    this.vs.scale.set(scale);
    this.vs.position.set(width / 2, height / 2);
    const resolution =
      scale <= 1 ? null : Math.min(4, Math.ceil(scale * Math.min(2, window.devicePixelRatio || 1) * 2) / 2);
    if (resolution !== this.textResolution) {
      this.textResolution = resolution;
      for (const root of [this.left, this.right, this.vs, this.back]) this.sharpen(root);
    }
  }

  /** Keeps text sharp on cards scaled above 1. */
  private sharpen(root: ContainerType) {
    // Pixi accepts null (follow the renderer) at run time; its typings only declare number
    if (root instanceof Text) root.resolution = this.textResolution as number;
    for (const child of root.children) this.sharpen(child);
  }

  destroy() {
    // Safe before or after stage teardown: once disposed it only removes the ticker callback.
    this.disposed = true;
    this.burst?.stop();
    this.burst = null;
    this.cancelFlip();
    this.shown = null;
    if (!this.back.destroyed) this.back.destroy({ children: true }); // may be detached while a face is shown
  }

  /** Idempotent; an interrupted reveal resets the slot to the face-down card. */
  private cancelFlip() {
    const stop = this.stopFlip;
    this.stopFlip = null;
    if (!stop) return;
    stop();
    if (!this.disposed) this.showBack();
  }

  /** Reveal finished: stop the ticker, keep the revealed face. */
  private finishFlip() {
    this.stopFlip?.();
    this.stopFlip = null;
  }

  private swap(slot: Container, content: Container) {
    for (const child of slot.removeChildren()) if (child !== this.back) child.destroy({ children: true });
    if (this.textResolution !== null) this.sharpen(content);
    slot.addChild(content);
  }

  /** Face-down, unsquashed card in the right slot, reusing the same objects. */
  private showBack() {
    if (this.disposed || this.right.destroyed) return;
    if (this.right.children.length !== 1 || this.right.children[0] !== this.back) this.swap(this.right, this.back);
    this.right.scale.x = this.right.scale.y; // undo a half-finished flip squash
  }

  /** Staged reveal (timings in cardReveal.config.ts), ending with REVEAL_DONE. */
  private flip(card: Card) {
    const ticker = this.ctx.app.ticker;
    this.showBack(); // every reveal starts from the same state: face down, unsquashed
    const face = cardFace(card);
    const part = (label: string) => face.getChildByLabel(label)!;
    const ovr = part('ovr') as Text;
    const [position, badge, name, team, stats, tier] = [
      part('position'),
      part('badge'),
      part('name'),
      part('team'),
      part('stats'),
      part('tier'),
    ];
    const tierAlpha = tier.alpha;
    const badgeScale = badge.scale.x;
    const nameY = name.y;
    for (const p of [ovr, position, badge, name, team, stats, tier]) p.alpha = 0;
    let elapsed = 0;
    let swapped = false;
    let lastRoll = 0;
    const step = (t: Ticker) => {
      elapsed += t.deltaMS;
      // 1. flip
      const f = Math.min(1, elapsed / T.flipMs);
      if (!swapped && f >= 0.5) {
        swapped = true;
        this.swap(this.right, face);
      }
      // relative to the current scale.y, so a resize in the middle of the flip cannot leave it squashed
      this.right.scale.x = this.right.scale.y * Math.abs(1 - 2 * f);
      // 2. PLAYER: badge pops in
      const b = window01(elapsed, T.badgeFrom, T.badgeMs);
      badge.alpha = Math.min(1, b * 2);
      badge.scale.set(badgeScale * ease.backOut(b));
      // 3. NAME: slides up
      const n = window01(elapsed, T.nameFrom, T.nameMs);
      name.alpha = n;
      name.y = nameY + T.nameRise * (1 - n);
      // 4. POSITION
      position.alpha = window01(elapsed, T.positionFrom, T.positionMs);
      // 5. TEAM: flag + club
      team.alpha = window01(elapsed, T.teamFrom, T.teamMs);
      // 6. ATT / CRE / DEF together
      stats.alpha = window01(elapsed, T.statsFrom, T.statsMs);
      tier.alpha = tierAlpha * window01(elapsed, T.tierFrom, T.tierMs);
      // 7. OVR rolls, then lands with a pop
      if (elapsed >= T.rollFrom && elapsed < T.rollEnd) {
        ovr.alpha = 1;
        if (elapsed - lastRoll > T.rollEveryMs) {
          lastRoll = elapsed;
          ovr.text = String(T.rollMin + Math.floor(Math.random() * T.rollRange));
        }
      } else if (elapsed >= T.rollEnd) {
        ovr.alpha = 1;
        ovr.text = String(card.ovr);
        ovr.scale.set(1 + 0.5 * (1 - ease.backOut(window01(elapsed, T.rollEnd, T.popMs))));
      }
      if (elapsed >= T.revealMs) {
        this.finishFlip();
        ovr.scale.set(1);
        this.ctx.emit({ type: 'REVEAL_DONE', ovr: card.ovr, tier: card.tier });
      }
    };
    ticker.add(step);
    this.stopFlip = () => ticker.remove(step);
  }
}
