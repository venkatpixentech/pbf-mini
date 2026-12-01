import { useCallback, useState } from 'react';

import { hasKey, translate, type Vars } from 'core/translations';
import { useLanguage } from 'core/translations/react';
import { ApiError } from 'core/services/apiError';

type Message = { text: string; vars?: Vars };

/** The shared dictionary key of a backend error code: INSUFFICIENT_BALANCE -> errorInsufficientBalance. */
export const errorKey = (code: string): string =>
  `error${code
    .toLowerCase()
    .split('_')
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join('')}`;

/**
 * Player-facing message state plus a `fail` that maps a backend error code to the game's copy.
 * A message (and each value of `errorText`) is either a translation key, which is translated when it is shown so
 * it follows a language switch, or plain text, shown as it is.
 */
export function useApiMessage(errorText: Record<string, string>) {
  const [raw, setRaw] = useState<Message | null>(null);
  useLanguage();
  const setMessage = useCallback(
    (text: string | null, vars?: Vars) => setRaw(text === null ? null : { text, vars }),
    [],
  );
  const fail = useCallback(
    (error: unknown) => {
      const code = error instanceof ApiError ? error.code : null;
      // a shared error text for the code (INSUFFICIENT_BALANCE -> errorInsufficientBalance), else the generic one
      const sharedKey = code ? errorKey(code) : null;
      const shared = sharedKey && hasKey(sharedKey) ? sharedKey : 'errorGeneric';
      setRaw({ text: (code && errorText[code]) || shared });
    },
    [errorText],
  );
  const message = raw && (hasKey(raw.text) ? translate(raw.text, raw.vars) : raw.text);
  return { message, setMessage, fail };
}
