// Pure URL and fit rules for PixDynamicSprite.ts; no Pixi import, so it runs in Node.
import { fitScale } from '../layout.ts';

export type UrlVerdict =
  { ok: true; url: string } | { ok: false; reason: 'empty' | 'invalid' | 'scheme' | 'extension' | 'origin' };

/**
 * Only http(s) from the page origin or `allowedOrigins`, with no credentials. An image extension is required:
 * without one Pixi cannot pick a parser and never rejects.
 */
export function checkImageUrl(raw: string | undefined | null, base: string, allowedOrigins: string[] = []): UrlVerdict {
  if (!raw) return { ok: false, reason: 'empty' };
  let url: URL;
  try {
    url = new URL(raw, base);
  } catch {
    return { ok: false, reason: 'invalid' };
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return { ok: false, reason: 'scheme' };
  if (url.username || url.password) return { ok: false, reason: 'invalid' };
  const last = url.pathname.split('/').pop() ?? '';
  if (!/\.(png|jpe?g|gif|webp|avif|svg)$/i.test(last)) return { ok: false, reason: 'extension' };
  const own = new URL(base).origin;
  if (url.origin !== own && !allowedOrigins.includes(url.origin)) return { ok: false, reason: 'origin' };
  return { ok: true, url: url.href };
}

export type Size = { width: number; height: number };
export type RectFit = { width: number; height: number; isForced?: boolean };

/** Stretched when forced, otherwise scaled to fit. */
export function imageSizeInRect(image: Size, rect: RectFit): Size {
  if (rect.isForced) return { width: rect.width, height: rect.height };
  const k = fitScale(image, rect, 'contain');
  return { width: image.width * k, height: image.height * k };
}
