// Rules every translation dictionary (public/assets/<folder>/locale/<lang>.json) follows. Used by the build
// (scripts/check-configs.ts: a broken dictionary stops it), by the browser fetcher (a broken file falls back to
// English instead of showing raw keys) and by npm run check. Plain TypeScript, so it runs in Node.

/** A language code as games declare it: 2 or 3 lowercase letters (ISO 639), e.g. 'en', 'pt', 'cnr'. */
export const LANGUAGE_CODE = /^[a-z]{2,3}$/;

/** Keys are flat camelCase names (letters and digits, starting lowercase): `reload`, `bootMaintenanceTitle`, `ftue1Cta`. */
export const KEY = /^[a-z][A-Za-z0-9]*$/;

/** The `{name}` placeholders of a text, sorted. */
export const placeholdersOf = (text: string): string[] =>
  [...text.matchAll(/\{([A-Za-z0-9_]+)\}/g)].map((m) => m[1]).sort();

/**
 * Returns the problems with a dictionary (an empty list when it is valid): an object of non-empty string values with
 * camelCase keys; given `shared` (a game dictionary), no key that the shared dictionary already has (shared and game
 * text share one set of names); and, given the English dictionary, exactly the English keys with the same
 * placeholders in each text.
 */
export function dictionaryProblems(
  dict: unknown,
  where: string,
  options: { shared?: Readonly<Record<string, string>>; english?: Readonly<Record<string, string>> } = {},
): string[] {
  if (typeof dict !== 'object' || dict === null || Array.isArray(dict)) return [`${where}: must be a JSON object`];
  const problems: string[] = [];
  const entries = Object.entries(dict as Record<string, unknown>);
  if (!entries.length) problems.push(`${where}: has no text`);
  for (const [key, value] of entries) {
    if (!KEY.test(key)) problems.push(`${where}: "${key}" is not a camelCase key such as "reload" or "ftue1Title"`);
    else if (options.shared && key in options.shared)
      problems.push(`${where}: "${key}" is already a shared key (common/locale); give the game's text its own name`);
    if (typeof value !== 'string' || !value.trim()) problems.push(`${where}: "${key}" must be a non-empty string`);
  }
  const { english } = options;
  if (english) {
    const own = dict as Record<string, unknown>;
    for (const key of Object.keys(english)) if (!(key in own)) problems.push(`${where}: missing "${key}"`);
    for (const [key, value] of entries) {
      if (!(key in english)) problems.push(`${where}: "${key}" is not in English`);
      else if (typeof value === 'string' && placeholdersOf(value).join() !== placeholdersOf(english[key]).join())
        problems.push(
          `${where}: "${key}" has placeholders {${placeholdersOf(value).join('}, {')}} but English has {${placeholdersOf(english[key]).join('}, {')}}`,
        );
    }
  }
  return problems;
}
