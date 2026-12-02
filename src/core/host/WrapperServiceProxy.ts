// Adapted from the legacy corelib/models/WrapperServiceProxy.ts: the window wiring of the host bridge (rules in HostMessages.ts).
// Security: explicit allowed origins and a bound host window, never posting to `*` (see docs/09, findings S2 and S3).
import { warnOnce } from 'core/utils/LoggerService';

import { type HostAdapter, pbfAdapter } from './HostAdapter';
import {
  buildOutbound,
  decide,
  type GameToHost,
  helloTargets,
  type HostToGame,
  normalizeOrigin,
  type RejectReason,
  validateHostConfig,
} from './HostMessages';

type DataOf<K extends HostToGame['messageName']> =
  Extract<HostToGame, { messageName: K }> extends { data: infer D } ? D : undefined;
export type HostHandlers = { [K in HostToGame['messageName']]?: (data: DataOf<K>) => void };

export type WrapperOptions = {
  /** `https://host[:port]`; empty makes the bridge inert. */
  allowedOrigins: string[];
  gameId: string;
  /** If unknown, read from the browser, else every allowed origin is greeted. */
  hostOrigin?: string;
  adapter?: HostAdapter;
  /** For tests; defaults to window.parent when framed. */
  parent?: Window | null;
  self?: Window;
  /** Read the host origin from ancestor origins or the referrer. Default true. */
  discoverHost?: boolean;
  /** Diagnostics and tests. */
  onPosted?: (message: unknown, targetOrigin: string) => void;
  /** Diagnostics; a rejected message is never delivered. */
  onRejected?: (reason: RejectReason, info: { origin: string }) => void;
};

export class WrapperServiceProxy {
  private readonly allowed: string[];
  private readonly self: Window;
  private readonly parent: Window | null;
  private readonly adapter: HostAdapter;
  private handlers: HostHandlers = {};
  private binding: { origin: string; source: unknown } | null = null;
  private listener: ((e: MessageEvent) => void) | undefined;
  private targets: string[] = [];
  private disposed = false;
  private readonly subscribers = new Set<() => void>();

  constructor(private readonly options: WrapperOptions) {
    this.allowed = validateHostConfig(options);
    this.self = options.self ?? window;
    this.adapter = options.adapter ?? pbfAdapter;
    this.parent =
      options.parent === undefined ? (this.self.parent !== this.self ? this.self.parent : null) : options.parent;
  }

  get enabled(): boolean {
    return !this.disposed && this.parent !== null && this.allowed.length > 0;
  }

  /** True after a valid HOST_INIT from the host window. */
  get connected(): boolean {
    return this.binding !== null && !this.disposed;
  }

  get hostOrigin(): string | undefined {
    return this.binding?.origin;
  }

  /** Never `*`. */
  get helloOrigins(): string[] {
    return [...this.targets];
  }

  subscribe = (listener: () => void): (() => void) => {
    this.subscribers.add(listener);
    return () => void this.subscribers.delete(listener);
  };

  getSnapshot = (): boolean => this.connected;

  private changed() {
    for (const s of [...this.subscribers]) s();
  }

  /** The legacy readURLParams plus sendCanvasReady; does nothing when not framed or no origin is allowed. */
  connect(handlers: HostHandlers = {}): () => void {
    this.handlers = handlers;
    if (this.disposed) return () => undefined;
    if (!this.allowed.length) warnOnce('host', 'no allowed origins: the host bridge is off');
    if (!this.enabled || this.listener) return () => this.dispose();
    this.listener = (event) => this.onMessage(event);
    this.self.addEventListener('message', this.listener);
    const ancestor = (this.self.location as Location & { ancestorOrigins?: DOMStringList }).ancestorOrigins?.[0];
    let referrerOrigin: string | undefined;
    try {
      referrerOrigin = this.self.document.referrer ? new URL(this.self.document.referrer).origin : undefined;
    } catch {
      referrerOrigin = undefined;
    }
    const discover = this.options.discoverHost !== false;
    this.targets = helloTargets({
      allowed: this.allowed,
      hostOrigin: this.options.hostOrigin,
      ancestorOrigin: discover ? ancestor : undefined,
      referrerOrigin: discover ? referrerOrigin : undefined,
    });
    this.sendCanvasReady();
    return () => this.dispose();
  }

  private onMessage(event: MessageEvent) {
    if (this.disposed) return;
    const decision = decide(
      { origin: event.origin, source: event.source, data: this.adapter.decode(event.data) },
      { enabled: this.enabled, allowed: this.allowed, parent: this.parent, binding: this.binding },
    );
    if (!decision.accept) {
      warnOnce('host', `a message was rejected (${decision.reason})`);
      this.options.onRejected?.(decision.reason, { origin: event.origin });
      return;
    }
    if (decision.bind) {
      this.binding = decision.bind;
      this.changed();
    }
    const m = decision.message;
    const handler = this.handlers[m.messageName] as ((data: unknown) => void) | undefined;
    handler?.('data' in m ? m.data : undefined);
  }

  /** Before the handshake only CANVAS_READY goes out; afterwards everything goes to the bound origin only. */
  public postDataToWrapper(msg: GameToHost): boolean {
    if (!this.enabled || !this.parent) return false;
    const envelope = buildOutbound(msg);
    const encoded = this.adapter.encode(msg, envelope);
    if (this.binding) {
      for (const m of encoded) this.post(m, this.binding.origin);
      return true;
    }
    if (msg.messageName !== 'CANVAS_READY') return false; // not connected: nothing but the greeting is sent
    for (const origin of this.targets) for (const m of encoded) this.post(m, origin);
    return this.targets.length > 0;
  }

  private post(message: unknown, targetOrigin: string) {
    this.parent!.postMessage(message, targetOrigin);
    this.options.onPosted?.(message, targetOrigin);
  }

  sendCanvasReady(): boolean {
    return this.postDataToWrapper({ messageName: 'CANVAS_READY', data: { gameId: this.options.gameId } });
  }
  sendClientReady(): boolean {
    return this.postDataToWrapper({ messageName: 'CLIENT_READY' });
  }
  updateBalanceToWrapper(balance: number): boolean {
    return this.postDataToWrapper({ messageName: 'UPDATE_BALANCE', data: { balance } });
  }
  sendSoundToggleTowrapper(soundOn: boolean): boolean {
    return this.postDataToWrapper({ messageName: 'TOGGLE_SOUND', data: { soundOn } });
  }
  sendShowPopup(data: { message: string; kind?: string }): boolean {
    return this.postDataToWrapper({ messageName: 'SHOW_POPUP', data });
  }
  sendShowSnackbar(data: { message: string; kind?: string }): boolean {
    return this.postDataToWrapper({ messageName: 'SHOW_SNACKBAR', data });
  }
  sendProgressUpdate(percent: number): boolean {
    return this.postDataToWrapper({ messageName: 'LOADING_PROGRESS', data: { percent } });
  }
  notifyAppHeight(height: number): boolean {
    return this.postDataToWrapper({ messageName: 'APP_HEIGHT', data: { height } });
  }
  sendReloadGame(): boolean {
    return this.postDataToWrapper({ messageName: 'RELOAD_APP' });
  }
  sendLaunchBanking(): boolean {
    return this.postDataToWrapper({ messageName: 'LAUNCH_BANKING' });
  }
  sendCloseApp(): boolean {
    return this.postDataToWrapper({ messageName: 'CLOSE_APP' });
  }
  sendLogout(): boolean {
    return this.postDataToWrapper({ messageName: 'LOGOUT' });
  }

  /** Safe to call more than once. */
  dispose(): void {
    if (this.disposed) return;
    if (this.listener) this.self.removeEventListener('message', this.listener);
    this.listener = undefined;
    this.disposed = true;
    this.binding = null;
    this.handlers = {};
    this.changed();
    this.subscribers.clear();
  }
}

export const createWrapperProxy = (options: WrapperOptions) => new WrapperServiceProxy(options);
export { normalizeOrigin };
