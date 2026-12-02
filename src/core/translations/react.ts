// React hooks for the translation store that re-render on a language switch.
import { useSyncExternalStore } from 'react';

import { type CoreKey, type Dictionary, getLanguage, onLanguageChange, translate, type Vars } from './index.ts';

export const useLanguage = (): string => useSyncExternalStore(onLanguageChange, getLanguage);

export function useCoreT() {
  useLanguage();
  return (key: CoreKey, vars?: Vars) => translate(key, vars);
}

/** Typed game + core keys; `useT` for React, `t` for Pixi code (redraw via onLanguageChange). */
export function makeTranslator<Game extends Dictionary>() {
  type Key = (keyof Game & string) | CoreKey;
  const t = (key: Key, vars?: Vars): string => translate(key, vars);
  const useT = () => {
    useLanguage();
    return t;
  };
  return { t, useT };
}
