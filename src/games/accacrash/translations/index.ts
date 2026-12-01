// Typed translator for Acca Crash: keys are this game's dictionary plus the shared core keys.
import { makeTranslator } from 'core/translations/react';

import type en from '../../../../public/assets/accacrash/locale/en.json';

export const { t, useT } = makeTranslator<typeof en>();
export type AccaKey = keyof typeof en;
