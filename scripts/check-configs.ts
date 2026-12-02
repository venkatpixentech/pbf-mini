// node --experimental-strip-types --no-warnings scripts/check-configs.ts [<gameId> ...] (npm run check and build)
// Checks game configs and files in public/assets, or in the configured ASSETS_ROOT.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, posix, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import { soundFile } from '../src/core/audio/SoundStep.ts';
import { type AssetDecl, validateGameConfigs } from '../src/core/config/GameConfig.ts';
import { dictionaryProblems } from '../src/core/translations/dictionary.ts';
import { assetsRoot } from './assetsRoot.mjs';

export const CONFIG_FILES = {
  'GameConfig.ts': 'gameConfig',
  'AssetConfig.ts': 'assetConfig',
  'SoundLoadConfig.ts': 'soundLoadConfig',
  'StatesConfig.ts': 'statesConfig',
  'UIConfig.ts': 'uiConfig',
} as const;

const all = readdirSync('src/games').filter((d) => existsSync(`src/games/${d}/index.ts`));
const ids = process.argv.slice(2).length ? process.argv.slice(2) : all;
const problems: string[] = [];
const commonDir = join(assetsRoot, 'common');
const commonExists = statSync(commonDir, { throwIfNoEntry: false })?.isDirectory();
if (!commonExists) problems.push('common/: asset folder is missing');
const sharedFiles = commonExists
  ? readdirSync(commonDir, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name !== '.gitkeep')
      .map((entry) => relative(commonDir, join(entry.parentPath, entry.name)).replaceAll('\\', '/'))
      .filter((file) => !file.startsWith('locale/'))
  : [];

const assetFileExists = (file: string) =>
  statSync(join(assetsRoot, file), { throwIfNoEntry: false })?.isFile() ?? false;

/** Files a declared asset needs: itself, plus the image a JSON atlas names. */
function filesOf(a: AssetDecl): string[] {
  const files = [a.src];
  const path = join(assetsRoot, a.src);
  if (a.src.endsWith('.json') && assetFileExists(a.src)) {
    const meta = (JSON.parse(readFileSync(path, 'utf8')) as { meta?: { image?: string } }).meta;
    if (meta?.image) files.push(posix.join(posix.dirname(a.src), meta.image));
  }
  return files;
}

for (const id of ids) {
  if (!statSync(join(assetsRoot, id), { throwIfNoEntry: false })?.isDirectory()) {
    problems.push(`${id}/: asset folder is missing`);
    continue;
  }
  for (const file of sharedFiles)
    if (assetFileExists(`${id}/${file}`))
      problems.push(`${id}/${file}: duplicates common/${file}; declare the shared asset from common/`);

  const dir = resolve('src/games', id, 'config');
  const loaded: Record<string, unknown> = {};
  for (const [file, name] of Object.entries(CONFIG_FILES)) {
    const path = join(dir, file);
    if (!existsSync(path)) {
      problems.push(`src/games/${id}/config/${file}: missing (every game has the five config files)`);
      continue;
    }
    const value = (await import(pathToFileURL(path).href))[name];
    if (value === undefined) problems.push(`src/games/${id}/config/${file}: must export \`${name}\``);
    loaded[name] = value;
  }
  if (Object.values(loaded).some((v) => v === undefined) || Object.keys(loaded).length < 5) continue;
  const c = loaded as Parameters<typeof validateGameConfigs>[1];
  try {
    validateGameConfigs(id, c);
  } catch (e) {
    problems.push(`src/games/${id}/config: ${(e as Error).message}`);
    continue;
  }
  for (const a of c.assetConfig.assets)
    for (const file of filesOf(a))
      if (!assetFileExists(file))
        problems.push(`src/games/${id}/config/AssetConfig.ts: "${a.alias}" needs ${file}, which is not in the assets`);
  // every non-English dictionary must have exactly the English keys with the same placeholders
  const readJson = (file: string): unknown => {
    try {
      return JSON.parse(readFileSync(join(assetsRoot, file), 'utf8'));
    } catch (e) {
      return existsSync(join(assetsRoot, file)) ? `${file}: not valid JSON (${(e as Error).message})` : undefined;
    }
  };
  const asDict = (d: unknown) => (d && typeof d === 'object' ? (d as Record<string, string>) : undefined);
  const dictionaries = (folder: string, shared?: Record<string, string>) => {
    const english = readJson(`${folder}/locale/en.json`);
    for (const lang of c.gameConfig.translations.languages) {
      const file = `${folder}/locale/${lang}.json`;
      const dict = lang === 'en' ? english : readJson(file);
      if (dict === undefined)
        problems.push(`${file}: missing (GameConfig translations.languages of ${id} lists "${lang}")`);
      else if (typeof dict === 'string') problems.push(dict);
      else
        problems.push(
          ...dictionaryProblems(dict, file, { shared, english: lang === 'en' ? undefined : asDict(english) }),
        );
    }
    return english;
  };
  // a game key must not reuse a shared key (both are looked up by the same name)
  const sharedEnglish = asDict(dictionaries('common'));
  if (c.gameConfig.translations.gameText) dictionaries(id, sharedEnglish);
  else {
    const localeDir = join(assetsRoot, id, 'locale');
    if (
      statSync(localeDir, { throwIfNoEntry: false })?.isDirectory() &&
      readdirSync(localeDir).some((file) => file.endsWith('.json') && assetFileExists(`${id}/locale/${file}`))
    )
      problems.push(`${id}/locale/: has dictionaries but GameConfig translations.gameText is false`);
  }

  for (const s of c.soundLoadConfig.soundFiles) {
    const languages = s.langEnabled ? c.gameConfig.translations.languages : [''];
    for (const lang of languages)
      for (const ext of ['mp3', 'ogg'] as const) {
        const file = soundFile(s, c.soundLoadConfig.soundPath, lang, ext);
        if (!assetFileExists(file))
          problems.push(
            `src/games/${id}/config/SoundLoadConfig.ts: "${s.name}" needs ${file}, which is not in the assets`,
          );
      }
  }
}

if (problems.length) {
  console.error(`check-configs found ${problems.length} problem(s):\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.log(`check-configs: ok (${ids.join(', ')}; assets under ${assetsRoot})`);
