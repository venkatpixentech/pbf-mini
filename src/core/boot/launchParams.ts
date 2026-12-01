// Launch parameters, read the way PBF reads them: operators open the game with a query string in the URL
// (PBF reads it from the hash, `#/home?token=...`); the plain query string is accepted too.
// The token is passed to the backend only; it is never logged or stored. On the first read it is kept in memory for
// the session and removed from the address bar (query and hash), so it does not stay in history, bookmarks or
// screenshots; every other parameter and the hash path are kept. Later reads (a language change in the hash) return
// the token captured at launch.

export type LaunchParams = {
  token: string | null;
  language: string;
  currency: string | null; // null: the backend decides
  lobbyUrl: string | null;
  bankingUrl: string | null;
};

type UrlParts = { search: string; hash: string };

const hashSplit = (hash: string) => {
  const at = hash.indexOf('?');
  return at < 0 ? { path: hash, query: '' } : { path: hash.slice(0, at), query: hash.slice(at + 1) };
};

/** The parameters in the URL as they are (token included). */
export function parseLaunchParams(location: UrlParts): LaunchParams {
  const q = new URLSearchParams(location.search);
  new URLSearchParams(hashSplit(location.hash).query).forEach((value, key) => q.set(key, value)); // hash wins, as in PBF
  const url = (key: string) => {
    const value = q.get(key);
    return value && /^https:\/\//.test(value) ? value : null; // only https links are honoured
  };
  return {
    token: q.get('token'),
    language: q.get('lang') ?? q.get('language') ?? 'en',
    currency: q.get('currency')?.toUpperCase() ?? null,
    lobbyUrl: url('lobbyUrl'),
    bankingUrl: url('bankingUrl'),
  };
}

/** The query and hash without `token`, other parameters and the hash path kept; null when there is no token. */
export function stripToken(location: UrlParts): UrlParts | null {
  const search = new URLSearchParams(location.search);
  const { path, query } = hashSplit(location.hash);
  const hashQuery = new URLSearchParams(query);
  if (!search.has('token') && !hashQuery.has('token')) return null;
  search.delete('token');
  hashQuery.delete('token');
  const s = search.toString();
  const h = hashQuery.toString();
  return { search: s ? `?${s}` : '', hash: h ? `${path}?${h}` : path === '#' ? '' : path };
}

type LaunchEnv = { location: UrlParts & { pathname: string }; replaceUrl(url: string): void };

/** A reader that captures the token on its first call and removes it from the URL on every call. */
export function createLaunchReader(env: LaunchEnv): () => LaunchParams {
  let token: string | null | undefined; // undefined: not captured yet
  return () => {
    const params = parseLaunchParams(env.location);
    if (token === undefined) token = params.token;
    const clean = stripToken(env.location);
    if (clean) env.replaceUrl(`${env.location.pathname}${clean.search}${clean.hash}`);
    return { ...params, token };
  };
}

let browserReader: (() => LaunchParams) | undefined;

/** The launch parameters of this page (token captured at the first call, then kept in memory only). */
export function readLaunchParams(): LaunchParams {
  browserReader ??= createLaunchReader({
    location: window.location,
    replaceUrl: (url) => window.history.replaceState(window.history.state, '', url),
  });
  return browserReader();
}
