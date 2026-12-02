// Rules every locale dictionary follows, shared by the build, the browser fetcher and npm run check.
// A broken file stops the build, and in the browser falls back to English instead of showing raw keys.

/** ISO 639: 2 or 3 lowercase letters. */
export const LANGUAGE_CODE = /^[a-z]{2,3}$/;

export const KEY = /^[a-z][A-Za-z0-9]*$/;

/** Sorted. */
export const placeholdersOf = (text: string): string[] =>
  [...text.matchAll(/\{([A-Za-z0-9_]+)\}/g)].map((m) => m[1]).sort();

/** Shared and game text share one key namespace; translations must match English keys and placeholders. */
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
