// Which blocking screen a failed boot shows; no React so it is checked in Node.
import { ApiError } from '../services/apiError.ts';
import { LoadError } from './loadQueue.ts';

/** Each has boot<Name>Title and boot<Name>Body keys in the shared dictionary. */
export type StartupErrorScreen =
  'maintenance' | 'sessionExpired' | 'sessionInvalid' | 'timeout' | 'network' | 'assetsFailed' | 'runtime';

/** E.g. bootMaintenanceTitle. */
export const bootTextKeys = <S extends StartupErrorScreen>(screen: S) => {
  const name = `${screen[0].toUpperCase()}${screen.slice(1)}` as Capitalize<S>;
  return { title: `boot${name}Title` as const, body: `boot${name}Body` as const };
};

const SCREENS: Record<string, StartupErrorScreen> = {
  MAINTENANCE: 'maintenance',
  SESSION_EXPIRED: 'sessionExpired',
  SESSION_INVALID: 'sessionInvalid',
  TIMEOUT: 'timeout',
  NETWORK: 'network',
  ASSETS_FAILED: 'assetsFailed',
  RUNTIME: 'runtime',
};

/** No usable server answer is a connection problem, not an invalid session: the server never said so. */
export function sessionFailureCode(error: unknown): string {
  if (error instanceof ApiError) return error.code;
  if (error instanceof LoadError && error.code === 'TIMEOUT') return 'TIMEOUT';
  return 'NETWORK';
}

/** An unknown server code is shown as "unable to start". */
export const startupErrorScreen = (code: string): StartupErrorScreen =>
  Object.prototype.hasOwnProperty.call(SCREENS, code) ? SCREENS[code] : 'sessionInvalid';
