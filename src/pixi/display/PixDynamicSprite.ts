// A sprite showing a remote image, shared and released per URL. Adapted from the legacy PixDynamicSprite.ts.
// Only http(s) URLs from the page origin or an allowlist are requested.
import { Container, Sprite, Texture, Assets } from 'pixi.js';

import { type AssetBackend, type AssetLease, createAssetRegistry } from '../assets/AssetRegistry';
import { checkImageUrl, imageSizeInRect, type RectFit } from './PixDynamicSpriteStep';

type RemoteImage = { url: string };

const backend: AssetBackend<RemoteImage> = {
  async load({ url }) {
    if (!Assets.resolver.hasKey(url)) Assets.add({ alias: url, src: url });
    await Assets.load(url);
  },
  async unload({ url }) {
    if (Assets.cache.has(url)) await Assets.unload(url);
  },
};

const registry = createAssetRegistry<RemoteImage>(backend, {
  keyOf: (a) => a.url,
  same: (a, b) => a.url === b.url,
  label: 'Remote image',
});

/** For tests. */
export const remoteImageStats = () => registry.stats();

export type DynamicSpriteOptions = {
  /** Origins besides the page's own. */
  allowedOrigins?: string[];
  boundingRect?: RectFit;
  /** Shown while loading and when an image fails or is refused. */
  fallback?: Texture;
  onLoaded?: (sprite: PixDynamicSprite) => void;
  onFailed?: (url: string, error: unknown) => void;
};

export class PixDynamicSprite extends Container {
  public static readonly IMAGE_LOADED = 'imageLoaded';

  private readonly image = new Sprite(Texture.EMPTY);
  private lease: AssetLease | null = null;
  private url = '';
  /** Bumped on every change, so a stale load result is ignored. */
  private token = 0;
  private options: DynamicSpriteOptions;

  constructor(options: DynamicSpriteOptions = {}) {
    super();
    this.options = options;
    this.addChild(this.image);
    this.image.anchor.set(0.5);
    this.showFallback();
  }

  /** '' when none. */
  get currentUrl(): string {
    return this.url;
  }

  set boundingRect(rect: RectFit | undefined) {
    this.options.boundingRect = rect;
    if (this.lease && this.image.texture !== Texture.EMPTY && this.image.texture !== this.options.fallback) this.fit();
  }

  /** Returns false when the URL is refused. */
  public showImage(image: string): boolean {
    const verdict = checkImageUrl(image, document.baseURI, this.options.allowedOrigins);
    this.token++;
    const mine = this.token;
    this.dropLease();
    if (!verdict.ok) {
      this.url = '';
      this.showFallback();
      this.options.onFailed?.(image, new Error(`Image URL refused (${verdict.reason})`));
      return false;
    }
    this.url = verdict.url;
    this.showFallback();
    const lease = registry.acquire([{ url: verdict.url }]);
    this.lease = lease;
    lease.ready.then(
      () => {
        if (mine !== this.token || this.destroyed) return; // stale: URL changed or sprite gone
        this.image.texture = Assets.get<Texture>(verdict.url) ?? Texture.EMPTY;
        this.fit();
        this.emit(PixDynamicSprite.IMAGE_LOADED, this);
        this.options.onLoaded?.(this);
      },
      (error: unknown) => {
        if (mine !== this.token || this.destroyed) return;
        this.showFallback();
        this.options.onFailed?.(verdict.url, error);
      },
    );
    return true;
  }

  /** Legacy alias of showImage. */
  public updateImage(image: string): boolean {
    return this.showImage(image);
  }

  /** Releases the image and shows the fallback. */
  public cleanUpGPU(): void {
    this.token++;
    this.url = '';
    this.dropLease();
    this.showFallback();
  }

  getWidth(): number {
    return this.image.width;
  }

  getHeight(): number {
    return this.image.height;
  }

  override destroy(): void {
    if (this.destroyed) return;
    this.token++;
    this.dropLease();
    // The shared texture belongs to the asset registry.
    super.destroy({ children: true, texture: false, textureSource: false });
  }

  private dropLease() {
    this.lease?.release();
    this.lease = null;
  }

  private showFallback() {
    this.image.texture = this.options.fallback ?? Texture.EMPTY;
    this.image.scale.set(1);
    if (this.options.fallback) this.fit();
  }

  private fit() {
    const tex = this.image.texture;
    const rect = this.options.boundingRect;
    this.image.scale.set(1);
    if (!rect) return;
    const size = imageSizeInRect({ width: tex.width, height: tex.height }, rect);
    this.image.width = size.width;
    this.image.height = size.height;
  }
}
