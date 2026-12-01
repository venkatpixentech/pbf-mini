// Which blocking screen a failed boot shows. Plain TypeScript (no React) so it is checked in Node
// (loadQueue.check.ts).
//
// Session start (the game's `api.init()`) fails in one of three ways:
//   - the server answered with an error: the game's backend throws ApiError with the server's code
//   - no answer in time: LoadError TIMEOUT from the boot's timeout
//   - anything else: no usable server answer (offline, DNS, refused connection, a reply that could not be read).
//     Shown as a connection problem, not as an invalid session, because the server never said the session was bad.
import { ApiError } from '../services/apiError.ts';
import { LoadError } from './loadQueue.ts';

/** The blocking error screens; each has boot<Name>Title and boot<Name>Body keys in the shared dictionary. */
export type StartupErrorScreen =
  'maintenance' | 'sessionExpired' | 'sessionInvalid' | 'timeout' | 'network' | 'assetsFailed' | 'runtime';

/** The shared dictionary keys of an error screen (public/assets/common/locale/en.json), e.g. bootMaintenanceTitle. */
export const bootTextKeys = <S extends StartupErrorScreen>(screen: S) => {
  const name = `${screen[0].toUpperCase()}${screen.slice(1)}` as Capitalize<S>;
  return { title: `boot${name}Title` as const, body: `boot${name}Body` as const };
};

// boot failure code -> its error screen
const SCREENS: Record<string, StartupErrorScreen> = {
  MAINTENANCE: 'maintenance',
  SESSION_EXPIRED: 'sessionExpired',
  SESSION_INVALID: 'sessionInvalid',
  TIMEOUT: 'timeout',
  NETWORK: 'network',
  ASSETS_FAILED: 'assetsFailed',
  RUNTIME: 'runtime',
};

/** The boot failure code for a failed session start. */
export function sessionFailureCode(error: unknown): string {
  if (error instanceof ApiError) return error.code;
  if (error instanceof LoadError && error.code === 'TIMEOUT') return 'TIMEOUT';
  return 'NETWORK';
}

/** The error screen for a boot failure code. A server code the boot does not know is shown as "unable to start". */
export const startupErrorScreen = (code: string): StartupErrorScreen =>
  Object.prototype.hasOwnProperty.call(SCREENS, code) ? SCREENS[code] : 'sessionInvalid';
