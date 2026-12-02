import { useCallback } from 'react';

import type { Vars } from 'core/translations';

import type { StageError } from 'pixi/stage/PixiStage';

/** Shared PixiStage `onError`/`onRecovered`: shows the display error message, cleared on recovery. */
export function useStageStatus(setMessage: (text: string | null, vars?: Vars) => void) {
  const onError = useCallback((e: StageError) => setMessage('displayError', { kind: e.kind }), [setMessage]);
  const onRecovered = useCallback(() => setMessage(null), [setMessage]);
  return { onError, onRecovered };
}
