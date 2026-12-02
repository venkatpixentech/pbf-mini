// Pure helpers for PixSpine.ts: fit placement, start times and error text. No Pixi or Spine import, so it runs in Node.
import { fitScale } from './layout.ts';
import type { SpinePlaceConfig } from '../config/viewConfig';

export type Box = { x: number; y: number; width: number; height: number };
export type SpineFit = NonNullable<SpinePlaceConfig['fit']>;

/** The pivot is the centre of the bounds, so the PixSpine position is the box centre. Empty bounds keep scale 1. */
export function fitPlacement(bounds: Box, fit: SpineFit): { scale: number; pivot: { x: number; y: number } } {
  if (!(bounds.width > 0 && bounds.height > 0)) return { scale: 1, pivot: { x: 0, y: 0 } };
  const scale = fitScale(bounds, fit, fit.mode);
  return { scale, pivot: { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 } };
}

/** Seconds along the playback direction; a number is clamped into the window. Undefined starts normally. */
export function resolveStartTime(
  startAt: 'first' | 'last' | number | undefined,
  animationStart: number,
  animationEnd: number,
): number | undefined {
  if (startAt === undefined) return undefined;
  if (startAt === 'first') return animationStart;
  if (startAt === 'last') return animationEnd;
  if (!Number.isFinite(startAt)) return undefined;
  return Math.min(animationEnd, Math.max(animationStart, startAt));
}

export const missingAnimationMessage = (name: string, names: string[]) =>
  `Spine animation "${name}" not found; the skeleton has: ${names.join(', ') || '(none)'}`;

export const missingSkinMessage = (name: string, names: string[]) =>
  `Spine skin "${name}" not found; the skeleton has: ${names.join(', ') || '(none)'}`;

/** Legacy aliases: asset `effects` loads as `effectsData` and `effectsAtlas`. */
export const spineAliases = (id: string) => ({ skeleton: `${id}Data`, atlas: `${id}Atlas` });
