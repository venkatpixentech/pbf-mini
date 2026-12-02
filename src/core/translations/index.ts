// Translation store shared by React and Pixi text; no React or Pixi imports so it runs in Node.
// Shared English is built in so loading and error screens have text even when nothing can be fetched.
import { setMoneyLocale } from '../services/money.ts';
import coreEn from '../../../public/assets/common/locale/en.json' with { type: 'json' };
import { pseudoDictionary } from './pseudo.ts';

export type Dictionary = Readonly<Record<string, string>>;
export type Vars = Record<string, string | number>;
export type CoreKey = keyof typeof coreEn;

/** Fetches `<folder>/locale/<lang>.json`; folder is 'common' or a game id. */
export type DictionaryFetcher = (folder: string, lang: string) => Promise<Dictionary>;

export type TranslationSources = {
  languages: readonly string[];
  /** Set only when the game has its own text. */
  game?: string;
  fetchDictionary: DictionaryFetcher;
};

export const PSEUDO_LANGUAGE = 'xx';
const LOCALES: Record<string, string> = { en: 'en-GB', [PSEUDO_LANGUAGE]: 'en-GB' };

let language = 'en';
let selected: Dictionary = coreEn;
let base: Dictionary = coreEn; // English: the fallback
let sources: TranslationSources = { languages: ['en'], fetchDictionary: () => Promise.reject(new Error('no sources')) };
const listeners = new Set<() => void>();
const reported = new Set<string>();
let onMissing: (message: string) => void = (message) => {
  if ((import.meta as { env?: { DEV?: boolean } }).env?.DEV) console.warn(`[translations] ${message}`);
};

/** The default reporter is a dev-only console warning. */
export function setMissingKeyHandler(handler: (message: string) => void) {
  onMissing = handler;
  reported.clear();
}

const report = (message: string) => {
  if (reported.has(message)) return;
  reported.add(message);
  onMissing(message);
};

/** `en-GB` and `EN` become `en`. */
export const normalizeLanguage = (requested: string | null | undefined): string =>
  (requested ?? 'en').trim().toLowerCase().split(/[-_]/)[0] || 'en';

export const localeOf = (lang: string): string => LOCALES[lang] ?? lang;

const interpolate = (text: string, vars?: Vars): string =>
  text.replace(/\{([A-Za-z0-9_]+)\}/g, (whole, name: string) => {
    if (vars && name in vars) return String(vars[name]);
    report(`value "${name}" not provided for "${text}"`);
    return whole;
  });

/** Falls back to English; an unknown key returns itself. */
export function translate(key: string, vars?: Vars): string {
  let text = selected[key];
  if (text === undefined) {
    if (language !== 'en') report(`key "${key}" is missing in "${language}", using English`);
    text = base[key];
  }
  if (text === undefined) {
    report(`key "${key}" does not exist`);
    return key;
  }
  return interpolate(text, vars);
}

/** Lets callers accept either a key or plain text. */
export const hasKey = (text: string): boolean => text in selected || text in base;

// Kept for live switching; a failed fetch is forgotten so it is retried.
const cache = new Map<string, Promise<Dictionary>>();
const fetchOnce = (from: TranslationSources, folder: string, lang: string): Promise<Dictionary> => {
  const key = `${folder}/${lang}`;
  let found = cache.get(key);
  if (!found) {
    found = from.fetchDictionary(folder, lang).catch((error: unknown) => {
      cache.delete(key);
      throw error;
    });
    cache.set(key, found);
  }
  return found;
};

/** Never rejects. */
async function englishOf(from: TranslationSources): Promise<Dictionary> {
  if (!from.game) return coreEn;
  const game = await fetchOnce(from, from.game, 'en').catch((error: unknown) => {
    report(`could not load the game's English text: ${String(error)}`);
    return {};
  });
  return { ...coreEn, ...game };
}

/** Rejects on a failed fetch; the caller falls back to English. */
async function buildDictionaries(lang: string, from: TranslationSources) {
  const english = await englishOf(from);
  if (lang === 'en') return { base: english, selected: english };
  if (lang === PSEUDO_LANGUAGE) return { base: english, selected: pseudoDictionary(english) };
  const [core, game] = await Promise.all([
    fetchOnce(from, 'common', lang),
    from.game ? fetchOnce(from, from.game, lang) : Promise.resolve({}),
  ]);
  return { base: english, selected: { ...core, ...game } };
}

/** Production builds never offer the pseudo test language. */
const pseudoAllowed = (): boolean => (import.meta as { env?: { PROD?: boolean } }).env?.PROD !== true;

export const availableLanguages = (from: TranslationSources = sources): string[] => [
  ...new Set(['en', ...(pseudoAllowed() ? [PSEUDO_LANGUAGE] : []), ...from.languages]),
];

export function resolveLanguage(requested: string | null | undefined, from: TranslationSources = sources): string {
  const lang = normalizeLanguage(requested);
  return availableLanguages(from).includes(lang) ? lang : 'en';
}

/** Resolves to the language actually used. */
export async function initTranslations(
  requested: string | null | undefined,
  from: TranslationSources,
): Promise<string> {
  // Same sources again (e.g. StrictMode's second boot) keep the cache.
  if (from.game !== sources.game || from.fetchDictionary !== sources.fetchDictionary) cache.clear();
  sources = from;
  return activate(resolveLanguage(requested, from));
}

/** No reload; unknown languages fall back to English. */
export async function setLanguage(requested: string | null | undefined): Promise<string> {
  return activate(resolveLanguage(requested, sources));
}

let switching = 0;
async function activate(lang: string): Promise<string> {
  const ticket = ++switching;
  const from = sources;
  const dictionaries = await buildDictionaries(lang, from).catch(async (error: unknown) => {
    report(`could not load language "${lang}": ${String(error)}; using English`);
    const english = await englishOf(from);
    return { base: english, selected: english, fellBack: true };
  });
  if (ticket !== switching) return language; // a newer switch won
  const next = 'fellBack' in dictionaries ? 'en' : lang;
  const d = dictionaries;
  language = next;
  base = d.base;
  selected = d.selected;
  setMoneyLocale(localeOf(next));
  if (typeof document !== 'undefined') document.documentElement.lang = next === PSEUDO_LANGUAGE ? 'en' : next;
  listeners.forEach((listener) => listener());
  return next;
}

export const getLanguage = (): string => language;

export function onLanguageChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const formatNumber = (value: number, options?: Intl.NumberFormatOptions): string =>
  new Intl.NumberFormat(localeOf(language), options).format(value);
