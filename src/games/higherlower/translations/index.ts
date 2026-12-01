// Typed translator for Higher or Lower: keys are this game's dictionary plus the shared core keys.
import { makeTranslator } from 'core/translations/react';

import type en from '../../../../public/assets/higherlower/locale/en.json';

export const { t, useT } = makeTranslator<typeof en>();
export type HolKey = keyof typeof en;
