// Device facts and asset variant, read from the window on first use.
// Adapted from the legacy corelib/models/DeviceConfigProxy.ts.
import { isMobile } from 'pixi.js';

import { type DeviceConfig, deviceConfig } from './DeviceConfigStep';

class DeviceConfigProxy {
  private _config: DeviceConfig | undefined;
  private _stageScale = 1;

  get stageScale(): number {
    return this._stageScale;
  }

  set stageScale(value: number) {
    this._stageScale = value;
  }

  /** Read lazily, so a screen need not call readDevice first. */
  get config(): DeviceConfig {
    if (!this._config) this.readDevice(window.innerWidth, window.innerHeight);
    return this._config!;
  }

  public readDevice(wid: number, ht: number): void {
    this._config = deviceConfig(wid, ht, isMobile, window.devicePixelRatio);
  }

  isDesktop(): boolean {
    return !isMobile.phone && !isMobile.tablet;
  }

  isDevice(): boolean {
    return !this.isDesktop();
  }

  /** 1 landscape, 2 portrait. */
  checkOrientation(): number {
    return this.config.orientation;
  }
}

export const DeviceProxy = new DeviceConfigProxy();
