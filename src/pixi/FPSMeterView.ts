// Dev-only FPS readout on the stage ticker. Adapted from the legacy corelib/pixiwrapper/FPSMeterView.ts.
import { Container, Text, type Ticker } from 'pixi.js';

const GREEN = 0x00ff00;
const RED = 0xff0000;
const YELLOW = 0xffff00;

export const fpsColor = (fps: number) => (fps > 50 ? GREEN : fps < 30 ? RED : YELLOW);

export class FPSMeterView extends Container {
  private readonly readout = new Text({ text: 'FPS : --', style: { fontSize: 14, fill: 0xffffff } });
  private readonly ticker: Ticker;
  private readonly onTick = () => this.updateFPS();
  private frames = 0;
  private elapsed = 0;

  constructor(ticker: Ticker) {
    super();
    this.ticker = ticker;
    this.readout.tint = YELLOW;
    this.addChild(this.readout);
    this.eventMode = 'none';
    ticker.add(this.onTick);
  }

  /** For tests. */
  get text(): string {
    return this.readout.text;
  }

  private updateFPS() {
    this.frames++;
    this.elapsed += this.ticker.elapsedMS;
    if (this.elapsed < 500) return;
    const fps = Math.round((this.frames * 1000) / this.elapsed);
    this.readout.text = `FPS : ${fps}`;
    this.readout.tint = fpsColor(fps);
    this.frames = 0;
    this.elapsed = 0;
  }

  override destroy(): void {
    if (this.destroyed) return;
    this.ticker.remove(this.onTick);
    super.destroy({ children: true });
  }
}

/** Dev builds with `?fps=1` only; the DEV branch is stripped from production builds. */
export function showFpsMeter(ticker: Ticker): FPSMeterView | null {
  if (!import.meta.env.DEV) return null;
  if (new URLSearchParams(window.location.search).get('fps') !== '1') return null;
  return new FPSMeterView(ticker);
}
