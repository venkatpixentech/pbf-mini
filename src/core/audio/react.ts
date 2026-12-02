// React access to the audio service: settings as state and one service per mounted screen.
import { useEffect, useState, useSyncExternalStore } from 'react';

import type { SoundGameConfig } from './SoundConfig';
import { SoundManager } from './SoundManager';
import { createSoundService, type SoundServiceProxy, type SoundSnapshot } from './SoundServiceProxy';

export function useSoundSettings(service: SoundServiceProxy | null): SoundSnapshot | null {
  return useSyncExternalStore(
    (cb) => (service ? service.subscribe(cb) : () => undefined),
    () => service?.getSnapshot() ?? null,
  );
}

export type GameSound = { service: SoundServiceProxy; manager: SoundManager };

/** Null until ready; a load failure leaves those sounds silent and never reaches the game. */
export function useSound(config: SoundGameConfig, options: { storageKey?: string } = {}): GameSound | null {
  const [sound, setSound] = useState<GameSound | null>(null);
  const storageKey = options.storageKey;
  useEffect(() => {
    const service = createSoundService({ soundPath: config.soundPath, storageKey });
    const manager = new SoundManager(config, service);
    service.unlockOn(window);
    // created in the effect so it is disposed with it (and recreated under StrictMode)
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSound({ service, manager });
    void service.loadSounds(config.soundFiles).catch(() => undefined);
    return () => {
      manager.dispose();
      service.dispose();
      setSound(null);
    };
  }, [config, storageKey]);
  return sound;
}
