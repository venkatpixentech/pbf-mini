// Typed config and validators for canvas views; a game edits one config file per view.
import type { ColorName, FontName } from './theme';

/** Applied by <CanvasFrame>. */
export type CanvasConfig = {
  /** Percentage of the visible screen height. */
  heightPct: number;
  minHeight: number;
  maxHeight: number;
};

// dvh follows the mobile browser bar; older browsers without it fall back to vh
const heightUnit = typeof CSS !== 'undefined' && CSS.supports?.('height', '1dvh') ? 'dvh' : 'vh';
export const canvasHeight = (c: CanvasConfig) =>
  `clamp(${c.minHeight}px, ${c.heightPct}${heightUnit}, ${c.maxHeight}px)`;

/** A theme colour name, or a raw 0xRRGGBB number. */
export type ColorRef = ColorName | number;

export type TextStyleConfig = {
  font: FontName;
  size: number;
  weight?: '400' | '600' | '700' | '800' | '900';
  color: ColorRef;
  letterSpacing?: number;
  align?: 'left' | 'center' | 'right';
  /** Needed for `maxLines` to have any effect. */
  wordWrapWidth?: number;
};

/** See UIUtil.bindInteractions. `event` must be unique in the scene. */
export type InteractionConfig = {
  event: string;
  cursor?: string;
  /** Per side, in the object's own units. */
  hitPadding?: number;
  /** Minimum on-screen hit size in CSS px; default 44, 0 turns it off. */
  minTarget?: number;
  /** Default 0.5. */
  disabledAlpha?: number;
  disabled?: boolean;
};

type Base = {
  /** Label of the built object, used by `getChildByLabel`. */
  id: string;
  x: number;
  y: number;
  alpha?: number;
  interactive?: InteractionConfig;
};

/**
 * `text` is literal, `bind` reads the data, `textKey` is a translation key that may hold `{token}`s from the data.
 * Only `textKey` texts follow language switches.
 */
export type TextElement = Base & {
  type: 'text';
  text?: string;
  bind?: string;
  textKey?: string;
  upper?: boolean;
  /** Default 0.5 0.5. */
  anchor?: { x: number; y: number };
  style: TextStyleConfig;
  /** Shrinks the font to fit; re-applied on a language switch. */
  maxWidth?: number;
  /** Shrinks the font until the text wraps to at most this many lines. */
  maxLines?: number;
};

/** Load the font as an AssetLoader `bmpfont`; `font` is the font's own name. */
export type BitmapTextElement = Base & {
  type: 'bitmapText';
  text?: string;
  bind?: string;
  textKey?: string;
  upper?: boolean;
  anchor?: { x: number; y: number };
  font: string;
  size: number;
  color: ColorRef;
  align?: 'left' | 'center' | 'right';
};

/** One `image`, or numbered frames `prefix` + n + `postfix`. `animationSpeed` is frames per tick. */
export type AnimatedSpriteElement = Base & {
  type: 'animatedSprite';
  image?: string;
  prefix?: string;
  postfix?: string;
  start?: number;
  end?: number;
  checkPoint?: 10 | 100;
  toAddZero?: boolean;
  skipFrame?: boolean;
  playReverse?: boolean;
  loop?: boolean;
  animationSpeed?: number;
  playOnStart?: boolean;
  scale?: number;
};

/** An empty slot the scene fills: `PixSpine.create` is async, so buildElements cannot. */
export type SpineElement = Base & { type: 'spine'; view: string };

/** `alias` may contain `{key}` tokens filled from the data, for example `{tier}Badge`. */
export type SpriteElement = Base & {
  type: 'sprite';
  alias: string;
  anchor?: { x: number; y: number };
  /** Keeps the aspect ratio when only one of width and height is set. */
  width?: number;
  height?: number;
  /** Never scale a sprite above 1 when fitting by `fitWidth`. */
  fitWidth?: number;
};

export type ShapeElement = Base & {
  type: 'shape';
  shape: 'roundRect' | 'rect' | 'circle' | 'arc' | 'polygon' | 'gradientRect';
  /** roundRect and rect: centred on x,y. circle: radius. */
  width?: number;
  height?: number;
  radius?: number;
  /** `{tier}` style tokens are not supported here; use `fillBind` to take a colour from the data. */
  fill?: ColorRef;
  fillBind?: string;
  fillAlpha?: number;
  /** `color` is used unless `colorBind` takes the colour from the data. */
  stroke?: { width: number; color?: ColorRef; colorBind?: string; alpha?: number };
  /** arc: radians. */
  startAngle?: number;
  endAngle?: number;
  /** polygon: x, y pairs. */
  points?: number[];
  /** gradientRect: start and end are 0..1 of the rectangle, default left to right. */
  colors?: number[];
  gradientStart?: { x: number; y: number };
  gradientEnd?: { x: number; y: number };
};

export type GroupElement = Base & {
  type: 'group';
  children: ElementConfig[];
};

export type ElementConfig =
  TextElement | BitmapTextElement | SpriteElement | AnimatedSpriteElement | ShapeElement | SpineElement | GroupElement;

export type ViewConfig<T extends Record<string, number> = Record<string, number>> = {
  canvas: CanvasConfig;
  assets: Array<{ alias: string; src: string }>;
  timings: T;
};

/** Meant to be caught at build and by npm run check, not by the player. */
export class ViewConfigError extends Error {}

export function validateCanvas(c: CanvasConfig, where = 'canvas'): void {
  const bad = (m: string) => {
    throw new ViewConfigError(`${where}: ${m}`);
  };
  for (const k of ['heightPct', 'minHeight', 'maxHeight'] as const) {
    if (!Number.isFinite(c[k])) bad(`${k} must be a finite number`);
  }
  if (c.heightPct <= 0 || c.heightPct > 100) bad('heightPct must be between 1 and 100');
  if (c.minHeight <= 0) bad('minHeight must be above 0');
  if (c.minHeight > c.maxHeight) bad('minHeight must not exceed maxHeight');
}

/** Ids must be unique per level. */
export function validateElements(elements: ElementConfig[], where = 'elements'): void {
  const seen = new Set<string>();
  for (const e of elements) {
    const at = `${where}.${e.id || '(no id)'}`;
    const bad = (m: string) => {
      throw new ViewConfigError(`${at}: ${m}`);
    };
    if (!e.id) bad('id is required');
    if (seen.has(e.id)) bad('duplicate id');
    seen.add(e.id);
    if (!Number.isFinite(e.x) || !Number.isFinite(e.y)) bad('x and y must be finite numbers');
    if (e.type === 'text') {
      if (e.text === undefined && !e.bind && !e.textKey) bad('text needs `text`, `bind` or `textKey`');
      if (e.style.size <= 0) bad('style.size must be above 0');
    } else if (e.type === 'sprite') {
      if (!e.alias) bad('sprite needs an alias');
    } else if (e.type === 'bitmapText') {
      if (e.text === undefined && !e.bind && !e.textKey) bad('bitmapText needs `text`, `bind` or `textKey`');
      if (!e.font) bad('bitmapText needs a font');
      if (!(e.size > 0)) bad('size must be above 0');
    } else if (e.type === 'animatedSprite') {
      if (!e.image && !(e.prefix !== undefined && e.postfix !== undefined && e.start! >= 0 && e.end! >= e.start!))
        bad('animatedSprite needs `image`, or `prefix`, `postfix`, `start` and `end`');
    } else if (e.type === 'spine') {
      if (!e.view) bad('spine needs a view name');
    } else if (e.type === 'shape') {
      if (
        e.shape === 'circle' || e.shape === 'arc'
          ? !(e.radius && e.radius > 0)
          : e.shape === 'polygon'
            ? false
            : !(e.width && e.height)
      )
        bad('shape needs a size');
      if (e.shape === 'arc' && !(Number.isFinite(e.startAngle) && Number.isFinite(e.endAngle)))
        bad('arc needs startAngle and endAngle');
      if (e.shape === 'polygon' && !(e.points && e.points.length >= 6 && e.points.length % 2 === 0))
        bad('polygon needs at least 3 points (x, y pairs)');
      if (e.shape === 'gradientRect' && !(e.colors && e.colors.length >= 2))
        bad('gradientRect needs at least 2 colors');
      if (e.fill === undefined && !e.fillBind && !e.stroke && e.shape !== 'gradientRect')
        bad('shape needs a fill or a stroke');
    } else {
      validateElements(e.children, at);
    }
  }
}

/** Paths are relative to the assets root. Loaded and shared through pixi/wrapper/SpineAssets. */
export type SpineAssetDef = { id: string; skeleton: string; atlas: string };

/** `fit` scales the skeleton bounds into a box: exports are often far larger than the canvas. */
export type SpinePlaceConfig = {
  x?: number;
  y?: number;
  scale?: number;
  pivot?: { x: number; y: number };
  flipX?: boolean;
  flipY?: boolean;
  fit?: { width: number; height: number; mode: 'contain' | 'cover' | 'none' };
};

export type SpineViewConfig = {
  /** `id` of a SpineAssetDef. */
  asset: string;
  defaultState?: string;
  /** Loops `defaultState`. */
  loop?: boolean;
  skin?: string | string[];
  /** Seconds; used when no pair in `mixes` applies. Default 0 (hard cut). */
  defaultMix?: number;
  mixes?: Array<{ from: string; to: string; duration: number }>;
  place?: SpinePlaceConfig;
  /** Size reported to layout; default: the drawn size. */
  boundingBox?: { width: number; height: number };
};

export function validateSpineAssets(defs: SpineAssetDef[], where = 'spine'): void {
  const seen = new Set<string>();
  for (const d of defs) {
    const bad = (m: string) => {
      throw new ViewConfigError(`${where}.${d.id || '(no id)'}: ${m}`);
    };
    if (!/^[A-Za-z][A-Za-z0-9_-]*$/.test(d.id ?? ''))
      bad('id must start with a letter and use letters, digits, - or _');
    if (seen.has(d.id)) bad('duplicate id');
    seen.add(d.id);
    if (!/\.(json|skel)$/i.test(d.skeleton ?? '')) bad('skeleton must be a .json or .skel file');
    if (!/\.atlas$/i.test(d.atlas ?? '')) bad('atlas must be an .atlas file');
  }
}

export function validateSpineViews(
  views: Record<string, SpineViewConfig>,
  defs: SpineAssetDef[],
  where = 'spineViews',
): void {
  const ids = new Set(defs.map((d) => d.id));
  const finite = (n: unknown) => typeof n === 'number' && Number.isFinite(n);
  for (const [name, v] of Object.entries(views)) {
    const bad = (m: string) => {
      throw new ViewConfigError(`${where}.${name}: ${m}`);
    };
    if (!ids.has(v.asset)) bad(`asset "${v.asset}" is not a declared Spine asset`);
    if (v.defaultMix !== undefined && !(finite(v.defaultMix) && v.defaultMix >= 0))
      bad('defaultMix must be a number of seconds, 0 or more');
    for (const m of v.mixes ?? []) {
      if (!m.from || !m.to) bad('a mix needs `from` and `to` animation names');
      if (!(finite(m.duration) && m.duration >= 0)) bad(`mix ${m.from} -> ${m.to}: duration must be 0 or more`);
    }
    const p = v.place;
    if (p) {
      for (const k of ['x', 'y', 'scale'] as const)
        if (p[k] !== undefined && !finite(p[k])) bad(`place.${k} must be a finite number`);
      if (p.scale !== undefined && p.scale <= 0) bad('place.scale must be above 0');
      if (p.pivot && !(finite(p.pivot.x) && finite(p.pivot.y))) bad('place.pivot needs finite x and y');
      if (p.fit && !(p.fit.width > 0 && p.fit.height > 0)) bad('place.fit needs a width and height above 0');
      if (p.fit && !['contain', 'cover', 'none'].includes(p.fit.mode))
        bad('place.fit.mode must be contain, cover or none');
    }
    if (typeof v.skin === 'string' ? !v.skin : v.skin?.some((s) => !s)) bad('skin names must not be empty');
  }
}

/**
 * `sequence` loads several sheets: `{n}` in src becomes 0, 1, ... with aliases `<alias>0`, `<alias>1`, ...
 * `src` may hold `{res}` (`@1x` or `@0.5x`, from DeviceConfigProxy); `font` is canvas-only.
 */
export type AssetDef =
  | { kind?: 'image' | 'atlas'; alias: string; src: string }
  | { kind: 'sequence'; alias: string; src: string; sheets: number | { '@1x': number; '@0.5x': number } }
  | { kind: 'font'; alias: string; family: string; src: string }
  | { kind: 'bmpfont'; alias: string; src: string };

/** Assets a scene loads and releases together. */
export type AssetBundleDef = { id: string; assets: AssetDef[] };

const ASSET_KINDS = ['image', 'atlas', 'sequence', 'font', 'bmpfont'];

export function validateAssets(defs: AssetDef[], where = 'assets'): void {
  const seen = new Set<string>();
  for (const d of defs) {
    const bad = (m: string) => {
      throw new ViewConfigError(`${where}.${d.alias || '(no alias)'}: ${m}`);
    };
    if (!d.alias) bad('alias is required');
    if (seen.has(d.alias)) bad('duplicate alias');
    seen.add(d.alias);
    if (!d.src) bad('src is required');
    if (d.kind && !ASSET_KINDS.includes(d.kind)) bad(`unknown kind "${String(d.kind)}"`);
    if (d.kind === 'sequence') {
      const n = typeof d.sheets === 'number' ? [d.sheets] : [d.sheets?.['@1x'], d.sheets?.['@0.5x']];
      if (!n.every((x) => Number.isInteger(x) && (x as number) > 0)) bad('sheets must be whole numbers above 0');
      if (!d.src.includes('{n}')) bad('a sequence src needs {n}');
    }
    if (d.kind === 'font' && !d.family) bad('a font needs a family name');
  }
}

/** An alias may appear in two bundles only with the same file. */
export function validateBundles(bundles: AssetBundleDef[], where = 'bundles'): void {
  const ids = new Set<string>();
  const files = new Map<string, string>();
  for (const b of bundles) {
    if (!b.id) throw new ViewConfigError(`${where}: a bundle needs an id`);
    if (ids.has(b.id)) throw new ViewConfigError(`${where}.${b.id}: duplicate bundle id`);
    ids.add(b.id);
    validateAssets(b.assets, `${where}.${b.id}`);
    for (const a of b.assets) {
      const seen = files.get(a.alias);
      if (seen !== undefined && seen !== a.src)
        throw new ViewConfigError(`${where}.${b.id}.${a.alias}: alias is also used with another file (${seen})`);
      files.set(a.alias, a.src);
    }
  }
}

/** Event names must be unique across nested groups too. */
export function validateInteractions(elements: ElementConfig[], where = 'elements'): void {
  const seen = new Set<string>();
  const walk = (list: ElementConfig[], at: string) => {
    for (const e of list) {
      const here = `${at}.${e.id}`;
      const i = e.interactive;
      if (i) {
        const bad = (m: string) => {
          throw new ViewConfigError(`${here}.interactive: ${m}`);
        };
        if (!i.event) bad('event is required');
        if (seen.has(i.event)) bad(`duplicate event "${i.event}"`);
        seen.add(i.event);
        for (const k of ['hitPadding', 'minTarget'] as const)
          if (i[k] !== undefined && !(Number.isFinite(i[k]) && (i[k] as number) >= 0)) bad(`${k} must be 0 or more`);
        if (i.disabledAlpha !== undefined && !(i.disabledAlpha >= 0 && i.disabledAlpha <= 1))
          bad('disabledAlpha must be between 0 and 1');
      }
      if (e.type === 'group') walk(e.children, here);
    }
  };
  walk(elements, where);
}
