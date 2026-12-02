// URLs for public/assets valid at any deployment path, with a ?v=<content hash> so hosts can cache them as immutable.

declare const __ASSET_VERSIONS__: Record<string, string>;

const ROOT = `${import.meta.env.BASE_URL}assets/`;
const versions: Record<string, string> = typeof __ASSET_VERSIONS__ === 'undefined' ? {} : __ASSET_VERSIONS__;

/** `src` is relative to public/assets. */
export function assetUrl(src: string): string {
  const v = versions[src];
  return v ? `${ROOT}${src}?v=${v}` : ROOT + src;
}
