// Adapter template. Supply the confirmed backend mapping before selecting it in app/GameApp.ts.
import { createHttpTransport, type HttpTransportConfig } from '../../../core/api/transport.ts';
import type { CashOutResponse, HigherLowerApi, InitResponse, PickResponse, ResultResponse } from './types.ts';

export type HigherLowerClientConfig = HttpTransportConfig & {
  /** Map each operation to the backend's URL, method and payload, including current session fields. */
  encode: NonNullable<HttpTransportConfig['encode']>;
  /** Enable only after the backend confirms that repeated request IDs cannot debit twice. */
  requestDedupe?: boolean;
};

export function createClient({ requestDedupe = false, ...config }: HigherLowerClientConfig): HigherLowerApi {
  const transport = createHttpTransport(config);

  return {
    capabilities: { requestDedupe },
    init: () => transport.send<InitResponse>({ op: 'init' }),
    pick: (roundId, market, stake, requestId) =>
      transport.send<PickResponse>({ op: 'pick', payload: { roundId, market, stake }, requestId }),
    result: (roundId) => transport.send<ResultResponse>({ op: 'result', payload: { roundId } }),
    cashOut: (requestId) => transport.send<CashOutResponse>({ op: 'cashOut', requestId }),
  };
}
