// Ref-counted asset sharing with loads and unloads serialised per key. Pure bookkeeping, checked in Node;
// Pixi work sits behind an `AssetBackend`.

export type AssetBackend<Def> = {
  /** Called before every load, e.g. the lazy Spine runtime. */
  ensureRuntime?(): Promise<void>;
  load(def: Def): Promise<void>;
  /** Must tolerate a half-registered asset: failed loads are cleaned up here too. */
  unload(def: Def): Promise<void>;
};

export type AssetLease = {
  keys: string[];
  ready: Promise<void>;
  /** Idempotent and valid at any time, even mid-load. */
  release(): void;
};

export type AssetRegistry<Def> = {
  acquire(defs: Def[]): AssetLease;
  /** For tests and harnesses. */
  stats(): Record<string, { refs: number; loaded: boolean }>;
};

export type RegistryOptions<Def> = {
  keyOf(def: Def): string;
  /** A key may not change files while in use. */
  same(a: Def, b: Def): boolean;
  /** For error messages, e.g. 'Spine asset'. */
  label: string;
  onUnloadError?(key: string, error: unknown): void;
};

type Entry<Def> = {
  def: Def;
  refs: number;
  loaded: boolean;
  /** A load was attempted since the last unload, so even a failed one is cleaned up. */
  touched: boolean;
  /** Never rejects. */
  chain: Promise<void>;
};

export function createAssetRegistry<Def>(
  backend: AssetBackend<Def>,
  options: RegistryOptions<Def>,
): AssetRegistry<Def> {
  const { keyOf, same, label } = options;
  const onUnloadError =
    options.onUnloadError ?? ((key: string, error: unknown) => console.warn(`[assets] unload ${key} failed`, error));
  const entries = new Map<string, Entry<Def>>();

  async function load(e: Entry<Def>) {
    if (e.refs === 0 || e.loaded) return; // released before its turn, or already loaded for an earlier acquire
    e.touched = true;
    await backend.ensureRuntime?.();
    await backend.load(e.def);
    e.loaded = true;
  }

  async function unloadIfIdle(e: Entry<Def>) {
    if (e.refs > 0 || !e.touched) return; // a newer acquire is waiting, or nothing was ever loaded
    try {
      await backend.unload(e.def);
    } catch (error) {
      onUnloadError(keyOf(e.def), error);
    }
    e.loaded = false;
    e.touched = false;
  }

  return {
    acquire(defs) {
      const unique = new Map<string, Def>();
      for (const d of defs) {
        const seen = unique.get(keyOf(d));
        if (seen && !same(seen, d)) throw new Error(`${label} "${keyOf(d)}" is declared twice with different files`);
        unique.set(keyOf(d), d);
      }
      for (const [key, d] of unique) {
        const held = entries.get(key);
        if (held && (held.refs > 0 || held.touched) && !same(held.def, d))
          throw new Error(`${label} "${key}" is already in use with different files`);
      }
      const steps: Promise<void>[] = [];
      const held: Entry<Def>[] = [];
      for (const [key, d] of unique) {
        let e = entries.get(key);
        if (!e) entries.set(key, (e = { def: d, refs: 0, loaded: false, touched: false, chain: Promise.resolve() }));
        else e.def = d;
        e.refs++;
        held.push(e);
        const step = e.chain.then(() => load(e));
        e.chain = step.catch(() => {}); // a failed load must not stop later loads or unloads of this asset
        steps.push(step);
      }
      const ready = Promise.all(steps).then(() => undefined);
      ready.catch(() => {}); // callers that await `ready` still see the failure; an ignored lease does not warn
      let released = false;
      return {
        keys: [...unique.keys()],
        ready,
        release() {
          if (released) return;
          released = true;
          for (const e of held) {
            e.refs--;
            e.chain = e.chain.then(() => unloadIfIdle(e)).catch(() => {});
          }
        },
      };
    },
    stats() {
      return Object.fromEntries([...entries].map(([key, e]) => [key, { refs: e.refs, loaded: e.loaded }]));
    },
  };
}
