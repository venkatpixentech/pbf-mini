// Eases a scroll axis back into range. Adapted from the legacy corelib/pixiwrapper/ScrollSpring.ts.
import { Spring } from './Spring';

export default class ScrollSpring {
  done = false;
  to: number;

  protected _spring: Spring;
  protected _pos: number;
  protected _speed = 0;
  protected _correctSpeed = false;

  constructor() {
    this._spring = new Spring();
    this._pos = 0;
    this.to = 0;
  }

  start(speed: number, pos: number, to: number): void {
    this._speed = speed;
    this._pos = pos;
    this.to = to;
    this.done = false;

    this._spring.x = this._pos;
    this._spring.tx = this.to;

    const diff = this.to - this._pos;
    const toDirection = Math.abs(diff) / diff;
    const currentDirection = Math.abs(this._speed) / this._speed;

    if (toDirection !== currentDirection) {
      this._correctSpeed = true;
    } else {
      this._correctSpeed = false;
    }
  }

  update(): number {
    const diff = this.to - this._pos;

    if (Math.abs(diff) < 0.05) {
      this._pos = this.to;
      this.done = true;
    } else {
      // Simple easing instead of the Spring; the multiplier sets the speed.
      this._pos += diff * 0.2;
    }

    return this._pos;
  }

  cancel(): void {
    // matches jux interface
  }
}
