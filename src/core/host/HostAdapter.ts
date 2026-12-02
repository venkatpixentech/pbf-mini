// Where an operator's message format would plug in; the bridge still validates, so an adapter cannot widen what is accepted.
// No operator adapter is implemented yet (see docs/09, Q10).
import type { Envelope, GameToHost } from './HostMessages';

export interface HostAdapter {
  readonly name: string;
  /** Most hosts want exactly one message. */
  encode(message: GameToHost, envelope: Envelope): unknown[];
  decode(raw: unknown): unknown;
}

export const pbfAdapter: HostAdapter = {
  name: 'pbf',
  encode: (_message, envelope) => [envelope],
  decode: (raw) => raw,
};
