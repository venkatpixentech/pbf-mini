// Pure tap/drag, press-tracking and hit-area rules; no Pixi import so it runs in Node. Wired in UIUtilService.ts.
// Thresholds are CSS px; geometry is in scene root units, and `screenScale` is CSS px per root unit.

export type PointerKind = 'mouse' | 'touch' | 'pen';
export const pointerKind = (type: string | undefined): PointerKind =>
  type === 'touch' || type === 'pen' ? type : 'mouse';

/** Moving further than this turns a tap into a drag. */
export const TAP_MOVE_CSS = 10;
/** Smallest comfortable touch target. */
export const MIN_TARGET_CSS = 44;

export type Rect = { x: number; y: number; width: number; height: number };
export type Expansion = { left: number; top: number; right: number; bottom: number };

export type CancelReason = 'outside' | 'pointercancel' | 'disabled' | 'blocked' | 'removed' | 'claimed';

/**
 * Every press ends in `release` (then maybe `tap`) or `cancel`; an outside release emits both. Teardown is silent.
 * Tap `x` and `y` are in scene root units.
 */
export type SceneInteraction =
  | { type: 'tap'; target: string; pointer: PointerKind; x: number; y: number }
  | { type: 'press' | 'release' | 'hover' | 'out'; target: string; pointer: PointerKind }
  | { type: 'cancel'; target: string; reason: CancelReason };

type Press = { pointerId: number; target: string; startX: number; startY: number; moved: boolean };

/**
 * One press per target: the first pointer wins. Methods return what happened so the caller
 * emits exactly one event per outcome.
 */
export class PressTracker {
  private byPointer = new Map<number, Press>();
  private byTarget = new Map<string, number>();

  /** False when the target or the pointer is already busy. */
  down(pointerId: number, target: string, x: number, y: number): boolean {
    if (this.byTarget.has(target) || this.byPointer.has(pointerId)) return false;
    this.byPointer.set(pointerId, { pointerId, target, startX: x, startY: y, moved: false });
    this.byTarget.set(target, pointerId);
    return true;
  }

  /** Once past the threshold the press can no longer be a tap. */
  move(pointerId: number, x: number, y: number, threshold = TAP_MOVE_CSS): void {
    const p = this.byPointer.get(pointerId);
    if (p && !p.moved && Math.hypot(x - p.startX, y - p.startY) > threshold) p.moved = true;
  }

  /** Null when there was no press. */
  up(pointerId: number, x: number, y: number, inside: boolean, threshold = TAP_MOVE_CSS) {
    const p = this.byPointer.get(pointerId);
    if (!p) return null;
    this.move(pointerId, x, y, threshold);
    this.remove(p);
    return { target: p.target, tap: inside && !p.moved, outside: !inside };
  }

  cancelPointer(pointerId: number): string | null {
    const p = this.byPointer.get(pointerId);
    if (!p) return null;
    this.remove(p);
    return p.target;
  }

  cancelTarget(target: string): boolean {
    const id = this.byTarget.get(target);
    if (id === undefined) return false;
    this.cancelPointer(id);
    return true;
  }

  cancelAll(): string[] {
    const targets = [...this.byTarget.keys()];
    this.byPointer.clear();
    this.byTarget.clear();
    return targets;
  }

  targetOf(pointerId: number): string | undefined {
    return this.byPointer.get(pointerId)?.target;
  }

  isPressed(target: string): boolean {
    return this.byTarget.has(target);
  }

  get size(): number {
    return this.byPointer.size;
  }

  private remove(p: Press) {
    this.byPointer.delete(p.pointerId);
    this.byTarget.delete(p.target);
  }
}

/** Per-side growth in root units: `padding`, then more until each axis is at least `minTarget` CSS px. */
export function wantedExpansion(
  size: { width: number; height: number },
  screenScale: number,
  padding: number,
  minTarget: number,
): Expansion {
  const scale = Number.isFinite(screenScale) && screenScale > 0 ? screenScale : 1;
  const p = Math.max(0, padding || 0);
  const axis = (extent: number) => {
    const withPadding = Math.max(0, extent) + 2 * p;
    const missing = Math.max(0, minTarget / scale - withPadding);
    return p + missing / 2;
  };
  const x = axis(size.width);
  const y = axis(size.height);
  return { left: x, right: x, top: y, bottom: y };
}

/**
 * Close objects split the gap between them, so tap ownership does not depend on drawing order.
 * Overlapping objects are not limited by each other: the topmost wins, as in Pixi.
 */
export function limitExpansion(items: Array<{ id: string; rect: Rect; want: Expansion }>): Map<string, Expansion> {
  const out = new Map<string, Expansion>();
  for (const a of items) {
    const e = { ...a.want };
    for (const b of items) {
      if (b === a) continue;
      const aTop = a.rect.y - a.want.top;
      const aBottom = a.rect.y + a.rect.height + a.want.bottom;
      const aLeft = a.rect.x - a.want.left;
      const aRight = a.rect.x + a.rect.width + a.want.right;
      const sharesRows = b.rect.y < aBottom && b.rect.y + b.rect.height > aTop;
      const sharesColumns = b.rect.x < aRight && b.rect.x + b.rect.width > aLeft;
      if (sharesRows) {
        const gapRight = b.rect.x - (a.rect.x + a.rect.width);
        if (gapRight >= 0) e.right = Math.min(e.right, gapRight / 2);
        const gapLeft = a.rect.x - (b.rect.x + b.rect.width);
        if (gapLeft >= 0) e.left = Math.min(e.left, gapLeft / 2);
      }
      if (sharesColumns) {
        const gapBelow = b.rect.y - (a.rect.y + a.rect.height);
        if (gapBelow >= 0) e.bottom = Math.min(e.bottom, gapBelow / 2);
        const gapAbove = a.rect.y - (b.rect.y + b.rect.height);
        if (gapAbove >= 0) e.top = Math.min(e.top, gapAbove / 2);
      }
    }
    out.set(a.id, e);
  }
  return out;
}
