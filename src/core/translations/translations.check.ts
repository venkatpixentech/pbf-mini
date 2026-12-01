// Self-check for the translation system: node --experimental-strip-types src/core/translations/translations.check.ts
// Covers lookup, interpolation, English fallback, missing-key detection, the pseudo language, live switching, a
// failed fetch (English kept, with the game's English), the latest switch winning over a slow one, number and money
// formatting, the dictionary rules, and that every translation key used in game code exists in its dictionary.
// The second language here, `fr`, is test-only: it is served by an in-memory fetcher, never shipped.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import coreEn from '../../../public/assets/common/locale/en.json' with { type: 'json' };
import { formatMoney } from '../services/money.ts';
import { dictionaryProblems, LANGUAGE_CODE, placeholdersOf } from './dictionary.ts';
import {
  availableLanguages,
  type Dictionary,
  type DictionaryFetcher,
  formatNumber,
  getLanguage,
  hasKey,
  initTranslations,
  localeOf,
  normalizeLanguage,
  onLanguageChange,
  PSEUDO_LANGUAGE,
  resolveLanguage,
  setLanguage,
  setMissingKeyHandler,
  translate,
} from './index.ts';
import { pseudo } from './pseudo.ts';

const assert = (ok: boolean, message: string) => {
  if (!ok) throw new Error(`translations.check: ${message}`);
};

const missing: string[] = [];
setMissingKeyHandler((m) => missing.push(m));

// an in-memory "public/assets": shared and game dictionaries, with a test-only second language
const files: Record<string, Dictionary> = {
  'common/fr': { reload: 'Recharger' },
  'probe/en': { hello: 'Hello {name}', onlyInEnglish: 'Only in English' },
  'probe/fr': { hello: 'Bonjour {name}' },
};
const fetched: string[] = [];
const fetchDictionary: DictionaryFetcher = async (folder, lang) => {
  fetched.push(`${folder}/${lang}`);
  const d = files[`${folder}/${lang}`];
  if (!d) throw new Error(`${folder}/locale/${lang}.json: HTTP 404`);
  return d;
};
const sources = { languages: ['en', 'fr'], game: 'probe', fetchDictionary };

// 1. English: shared English is built in, the game's English is fetched
assert((await initTranslations('en', sources)) === 'en', 'initTranslations returns the language used');
assert(!fetched.includes('common/en'), 'shared English is built in, never fetched');
assert(translate('reload') === 'Reload', 'core key');
assert(translate('hello', { name: 'Sam' }) === 'Hello Sam', 'game key with a value');
assert(translate('loading', { percent: 40 }) === 'Loading 40%', 'core key with a number');
assert(hasKey('hello') && !hasKey('nope'), 'hasKey');

// 2. missing keys and missing values are reported once each, and do not throw
assert(translate('does.not.exist') === 'does.not.exist', 'unknown key returns itself');
translate('does.not.exist');
assert(missing.filter((m) => m.includes('does.not.exist')).length === 1, 'a missing key is reported once');
assert(translate('hello') === 'Hello {name}', 'a missing value leaves the placeholder');
assert(
  missing.some((m) => m.includes('"name" not provided')),
  'a missing value is reported',
);

// 3. another language: own text, English fallback for the rest
assert((await setLanguage('fr')) === 'fr', 'switching to a supported language');
assert(translate('hello', { name: 'Sam' }) === 'Bonjour Sam', 'game text in the selected language');
assert(translate('reload') === 'Recharger', 'shared text in the selected language');
assert(translate('onlyInEnglish') === 'Only in English', 'falls back to English');
assert(
  missing.some((m) => m.includes('"onlyInEnglish" is missing in "fr"')),
  'the fallback is reported',
);
assert(translate('stake') === 'Stake', 'a shared key missing in the language falls back to English');

// 4. language selection: only the game's languages; codes are normalised
assert(
  normalizeLanguage('EN-gb') === 'en' && normalizeLanguage(null) === 'en' && normalizeLanguage('pt_BR') === 'pt',
  'normalizeLanguage',
);
assert(resolveLanguage('FR-ca', sources) === 'fr', 'a regional code resolves to its language');
assert(resolveLanguage('de', sources) === 'en', 'a language the game does not list falls back to English');
assert(availableLanguages(sources).join() === ['en', PSEUDO_LANGUAGE, 'fr'].join(), 'available languages');

// 5. pseudo language: generated from English, placeholders kept, never a real translation
assert((await setLanguage(PSEUDO_LANGUAGE)) === PSEUDO_LANGUAGE, 'pseudo language');
const shown = translate('hello', { name: 'Sam' });
assert(shown.startsWith('[') && shown.endsWith(']') && shown.includes('Sam') && shown !== 'Hello Sam', 'pseudo text');
assert(pseudo('Loading {percent}%').includes('{percent}'), 'pseudo keeps placeholders');
assert(translate('loading', { percent: 7 }).includes('7%'), 'pseudo with a value');

// 6. live switching notifies subscribers
let notified = 0;
const off = onLanguageChange(() => notified++);
await setLanguage('en');
await setLanguage('fr');
off();
await setLanguage('en');
assert(notified === 2 && getLanguage() === 'en', 'listeners are called once per switch and unsubscribe works');

// 7. numbers and money follow the language's locale
assert(localeOf('en') === 'en-GB' && localeOf('de') === 'de', 'locales');
assert(formatMoney(1234.5, 'GBP') === '£1,234.50', 'money in English');
assert(formatNumber(1234.5) === '1,234.5', 'number in English');
assert(formatMoney(1234.5, 'GBP', 'de-DE').includes('1.234,50'), 'an explicit locale still wins');

// 8. a failed fetch falls back to English, keeping the game's English, and is tried again next time
const offline = new Set(['probe/fr']);
const flaky: DictionaryFetcher = (folder, lang) =>
  offline.has(`${folder}/${lang}`) ? Promise.reject(new Error('offline')) : fetchDictionary(folder, lang);
await initTranslations('en', { ...sources, fetchDictionary: flaky });
assert((await setLanguage('fr')) === 'en', 'a failed fetch falls back to English');
assert(translate('hello', { name: 'Sam' }) === 'Hello Sam', "the game's English is kept after a failed fetch");
offline.clear();
assert((await setLanguage('fr')) === 'fr', 'a failed fetch is tried again on the next switch');
// the game's English itself unavailable: shared English still works and the game falls back to its keys
await initTranslations('en', { ...sources, game: 'nogame', fetchDictionary: flaky });
assert(translate('reload') === 'Reload', 'shared English is available without any fetch');

// 9. the latest switch wins: a slow language that answers after a newer switch never replaces it
let release: () => void = () => {};
const slow: DictionaryFetcher = (folder, lang) =>
  lang === 'fr' && folder === 'common'
    ? new Promise((done) => (release = () => done(files['common/fr'])))
    : fetchDictionary(folder, lang);
await initTranslations('en', { ...sources, fetchDictionary: slow });
const pending = setLanguage('fr');
await new Promise((r) => setTimeout(r, 0));
await setLanguage('en');
release();
await pending;
assert(getLanguage() === 'en' && translate('reload') === 'Reload', 'a slow, older switch does not win');

// 10. the dictionary rules (the build applies them to every file under public/assets/*/locale/)
assert(
  ['en', 'pt', 'cnr'].every((c) => LANGUAGE_CODE.test(c)),
  'language codes',
);
assert(!['EN', 'en-GB', 'e', 'engl'].some((c) => LANGUAGE_CODE.test(c)), 'invalid language codes');
assert(placeholdersOf('Win {amount} in {round}').join() === 'amount,round', 'placeholders');
const english = { hello: 'Hello {name}', bye: 'Bye', ftue1Title: 'Step one' };
assert(dictionaryProblems(english, 'en').length === 0, 'a valid dictionary');
assert(dictionaryProblems(['x'], 'arr')[0].includes('JSON object'), 'an array is rejected');
assert(
  dictionaryProblems({ hello: 5 }, 'n').some((p) => p.includes('non-empty string')),
  'a non-string value',
);
for (const bad of ['hol.hello', 'Hello', 'hello_world', 'hello-world', '1hello'])
  assert(
    dictionaryProblems({ [bad]: 'x' }, 'k').some((p) => p.includes('camelCase')),
    `"${bad}" is not camelCase`,
  );
assert(
  dictionaryProblems({ reload: 'x' }, 'game', { shared: { reload: 'Reload' } }).some((p) => p.includes('shared key')),
  'a game key may not reuse a shared key',
);
const fr = (d: Record<string, string>) => dictionaryProblems(d, 'fr', { english });
assert(
  fr({ hello: 'Bonjour {name}', ftue1Title: 'Un' }).some((p) => p.includes('missing "bye"')),
  'a missing key',
);
assert(
  fr({ ...english, extra: 'x' }).some((p) => p.includes('not in English')),
  'an extra key',
);
assert(
  fr({ ...english, hello: 'Bonjour {nom}' }).some((p) => p.includes('placeholders')),
  'placeholders',
);
assert(fr({ hello: 'Bonjour {name}', bye: 'Au revoir', ftue1Title: 'Un' }).length === 0, 'a complete translation');

// 11. keys the compiler cannot see exist: t() and useCoreT() are typed against the English files, but keys passed to
// setMessage / translate / hasKey and Pixi `textKey` values are plain strings, so they are looked up here
const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
const UNTYPED = [
  /\b(?:setMessage|translate|hasKey)\(\s*['"]([A-Za-z0-9]+)['"]/g,
  /\btextKey:\s*['"]([A-Za-z0-9]+)['"]/g,
];
const usedIn = (file: string) => {
  const code = readFileSync(file, 'utf8');
  const keys = UNTYPED.flatMap((re) => [...code.matchAll(re)].map((m) => m[1]));
  // a message chosen by a condition, e.g. setMessage(won ? 'msgCorrect' : 'msgWrong'): the names in its branches
  for (const line of code.split('\n').filter((l) => /\bsetMessage\(/.test(l)))
    for (const m of line.matchAll(/[?:]\s*['"]([a-z][A-Za-z0-9]+)['"]/g)) keys.push(m[1]);
  return [...new Set(keys)];
};
let checked = 0;
const shared = coreEn as Record<string, string>;
for (const file of [...walk('src/core'), ...walk('src/pixi')].filter(
  (f) => /\.(ts|tsx)$/.test(f) && !f.endsWith('.check.ts'),
))
  for (const key of usedIn(file)) {
    checked++;
    assert(key in shared, `${file}: "${key}" is not in public/assets/common/locale/en.json`);
  }
for (const id of readdirSync('src/games')) {
  const own = join('public/assets', id, 'locale', 'en.json');
  const all = { ...shared, ...(existsSync(own) ? JSON.parse(readFileSync(own, 'utf8')) : {}) };
  for (const file of walk(join('src/games', id)).filter((f) => /\.(ts|tsx)$/.test(f) && !f.endsWith('.check.ts')))
    for (const key of usedIn(file)) {
      checked++;
      assert(key in all, `${file}: "${key}" is not in ${own} or the shared dictionary`);
    }
}
assert(checked > 0, 'checked at least one untyped key');

console.log(
  `translations.check: ok (lookup, values, fallback, missing keys, pseudo language, live switch, failed fetch, latest switch wins, formats, dictionary rules, ${checked} untyped keys exist)`,
);
process.exit(0);
