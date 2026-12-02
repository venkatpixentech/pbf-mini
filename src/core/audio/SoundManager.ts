// Adapted from the legacy corelib/sound/SoundManager.ts; the screen calls `handle` itself instead of a global event bus.
import type { SoundEntry, SoundGameConfig } from './SoundConfig';
import type { SoundServiceProxy } from './SoundServiceProxy';
import { matchingPlay, matchingStop } from './SoundStep';

export class SoundManager {
  private entries: SoundEntry[] = [];
  private disposed = false;

  constructor(
    config: SoundGameConfig,
    private readonly service: SoundServiceProxy,
  ) {
    this.addEvents(config);
  }

  addEvents(config: SoundGameConfig): void {
    this.entries = config.soundFiles;
  }

  /** Returns how many sounds were played or stopped. */
  handle(event: string, param?: string | number): number {
    if (this.disposed) return 0;
    const play = matchingPlay(this.entries, event, param);
    const stop = matchingStop(this.entries, event);
    for (const s of stop) this.onSoundStopEvent(s);
    for (const s of play) this.onSoundPlayEvent(s);
    return play.length + stop.length;
  }

  onSoundPlayEvent(sObj: SoundEntry): void {
    this.service.playSound(sObj);
  }

  onSoundStopEvent(sObj: SoundEntry): void {
    this.service.stopSound(sObj);
  }

  dispose(): void {
    this.disposed = true;
    this.entries = [];
  }
}
