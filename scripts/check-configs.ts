// node --experimental-strip-types --no-warnings scripts/check-configs.ts [<gameId> ...] (npm run check and build)
// Checks each game's configs and their declared assets, dictionaries and sounds. PBF_ASSETS_ROOT replaces public/assets.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, posix, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import { type AssetDecl, validateGameConfigs } from '../src/core/config/gameConfig.ts';
import { dictionaryProblems } from '../src/core/translations/dictionary.ts';

export const CONFIG_FILES = {
  'GameConfig.ts': 'gameConfig',
  'AssetConfig.ts': 'assetConfig',
  'SoundLoadConfig.ts': 'soundLoadConfig',
  'StatesConfig.ts': 'statesConfig',
  'UIConfig.ts': 'uiConfig',
} as const;

const assetsRoot = resolve(process.env.PBF_ASSETS_ROOT ?? 'public/assets');
const all = readdirSync('src/games').filter((d) => existsSync(`src/games/${d}/index.ts`));
const ids = process.argv.slice(2).length ? process.argv.slice(2) : all;
const problems: string[] = [];

/** Files a declared asset needs: itself, plus the image a JSON atlas names. */
function filesOf(a: AssetDecl): string[] {
  const files = [a.src];
  const path = join(assetsRoot, a.src);
  if (a.src.endsWith('.json') && existsSync(path)) {
    const meta = (JSON.parse(readFileSync(path, 'utf8')) as { meta?: { image?: string } }).meta;
    if (meta?.image) files.push(posix.join(posix.dirname(a.src), meta.image));
  }
  return files;
}

for (const id of ids) {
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
      if (!existsSync(join(assetsRoot, file)))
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
  else if (existsSync(join(assetsRoot, id, 'locale')))
    problems.push(`${id}/locale/: has dictionaries but GameConfig translations.gameText is false`);

  for (const s of c.soundLoadConfig.soundFiles) {
    if (s.langEnabled) continue;
    for (const ext of ['mp3', 'ogg']) {
      const file = `${c.soundLoadConfig.soundPath}${ext}/${s.name}.${ext}`;
      if (!existsSync(join(assetsRoot, file)))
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
