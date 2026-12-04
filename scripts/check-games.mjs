// npm run check:games: structure rules every game must follow (docs/03-GAME-DEVELOPMENT-GUIDE.md).
// 0. the folder name is lowercase letters and digits only (e.g. accacrash)
// 1. a game is a folder under src/games with an index.ts that re-exports app/GameApp.ts, which default-exports defineGame(...)
// 2. no imports of another game's code or asset paths, config id matches the folder, @game only in main.tsx/game.d.ts
// 3. it has a mock backend self-check (*.check.ts) that `npm run check` runs
// 4. app/GameApp.ts declares loadScreen and imports only api/, GameConfig, AssetConfig, *.config; pixi games declare startup
// 5. a renderer: 'dom' game never imports pixi.js, @pixi/*, Spine or src/pixi (it would load Pixi silently)
// 6. a renderer: 'pixi' game has a <PixiStage critical> (the loading overlay waits for it)
// 7. screens use the shared GameLayout and never reach for its CSS classes
// 8. src/core and src/pixi never import or name a game
// 9. app/GameApp.ts registers translations from gameConfig; dictionaries are JSON under public/assets, never TypeScript
// 10. src/core never imports Pixi in any form; the detector first proves itself on planted violations
// 11. the Spine runtime is never imported statically; only pixi/display/SpineRuntime.ts may import() it
// 12. nothing under src or tests imports legacy/
// 13. src/core/audio never imports Pixi (covered by 10)
// 14. the boot never imports core/audio or core/host statically
// 15. src/core/host never posts a message to "*"
// 16. every game has the five config files; app/GameApp.ts registers id, title, renderer from gameConfig
// 17. src/core/api imports no React or UI code (plain TypeScript, checked in Node)
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';

import { readGameMeta } from './gameMeta.mjs';

const CONFIG_FILES = ['GameConfig.ts', 'AssetConfig.ts', 'SoundLoadConfig.ts', 'StatesConfig.ts', 'UIConfig.ts'];

const gamesDir = resolve('src/games');
const ids = readdirSync(gamesDir).filter((d) => statSync(join(gamesDir, d)).isDirectory());
const checkScript = JSON.parse(readFileSync('package.json', 'utf8')).scripts.check ?? '';
const problems = [];
const rel = (f) => relative('.', f).replaceAll(sep, '/');
const text = (f) => readFileSync(f, 'utf8');

// `from '...'`, `import('...')` and bare `import '...'` (side-effect or CSS imports)
const IMPORT_SPEC = /(?:from\s+|import\s*\(\s*|import\s+)['"]([^'"]+)['"]/g;

const walk = (dir) =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });

const stripComments = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
/** Module specifiers in every form: static, `import type`, import(), `export ... from`, bare. */
const importsOf = (file, code = text(file)) => [...stripComments(code).matchAll(IMPORT_SPEC)].map((m) => m[1]);

// Pixi layer: pixi.js, @pixi/*, the Spine runtime, and src/pixi (by alias or relative path).
const PIXI_DIR = resolve('src/pixi');
const isPixiImport = (file, spec) =>
  /^(pixi\.js$|pixi\/|@pixi\/|@esotericsoftware\/spine-)/.test(spec) ||
  (spec.startsWith('.') && `${resolve(dirname(file), spec)}${sep}`.startsWith(`${PIXI_DIR}${sep}`));

// 10 (negative test): the detector must flag every form of core -> pixi import, or rule 10 proves nothing.
{
  const probe = resolve('src/core/app/__probe__.ts');
  const planted = {
    static: "import { PixiStage } from 'pixi/stage/PixiStage';",
    type: "import type { StageAsset } from 'pixi/stage/scene';",
    dynamic: "const m = await import('pixi/stage/preload');",
    reexport: "export { pixiStartup } from 'pixi/stage/startup';",
    star: "export * from 'pixi/stage/scene';",
    relative: "import { warmRenderer } from '../../pixi/stage/warmup';",
    package: "import { Assets } from 'pixi.js';",
    scoped: "import { Button } from '@pixi/ui';",
  };
  for (const [form, line] of Object.entries(planted))
    if (!importsOf(probe, line).some((spec) => isPixiImport(probe, spec)))
      problems.push(`check-games: the core -> pixi detector misses a ${form} import (${line})`);
  const allowed = ["import { assetUrl } from 'core/app/assetUrl';", "import { x } from './pixiLike';", '// pixi/stage/scene'];
  for (const line of allowed)
    if (importsOf(probe, line).some((spec) => isPixiImport(probe, spec)))
      problems.push(`check-games: the core -> pixi detector wrongly flags ${line}`);
}

for (const id of ids) {
  const root = join(gamesDir, id);
  const files = walk(root);
  const where = `src/games/${id}`;
  const sources = files.filter((f) => /\.(ts|tsx)$/.test(f) && !f.endsWith('.check.ts'));

  if (!/^[a-z][a-z0-9]*$/.test(id))
    problems.push(
      `${where}: folder name must be lowercase letters and digits only (no capitals, hyphens, spaces or other special characters)`,
    );

  const indexFile = join(root, 'index.ts');
  const appFile = join(root, 'app', 'GameApp.ts');
  const entry = existsSync(indexFile) ? text(indexFile) : '';
  const index = existsSync(appFile) ? text(appFile) : '';
  if (!entry) problems.push(`${where}: no index.ts (paused or unfinished game)`);
  else if (!/export \{ default \} from '\.\/app\/GameApp'/.test(entry))
    problems.push(`${where}/index.ts: must be \`export { default } from './app/GameApp';\``);
  if (!index) problems.push(`${where}/app/GameApp.ts: missing (the game definition and startup wiring live here)`);
  else if (!/export default defineGame\(/.test(index))
    problems.push(`${where}/app/GameApp.ts: must \`export default defineGame({...})\``);

  // folder map: views/ holds a <GameName>Screen.tsx; the old folder and file names are gone
  if (!files.some((f) => /[\\/]views[\\/][A-Z][A-Za-z0-9]*Screen\.tsx$/.test(f)))
    problems.push(`${where}/views: needs a <GameName>Screen.tsx root screen`);
  for (const dir of ['screens', 'view', 'lib', 'ui'])
    if (existsSync(join(root, dir)))
      problems.push(`${where}/${dir}: use views/, models/ or pixi/views/ (docs/03-GAME-DEVELOPMENT-GUIDE.md)`);
  for (const f of files.filter((x) => /[\\/]pixi[\\/]config[\\/]/.test(x) && /\.ts$/.test(x)))
    if (!/[\\/][A-Z][A-Za-z0-9]*Config(\.check)?\.ts$/.test(f))
      problems.push(`${rel(f)}: Pixi config files are named <Name>Config.ts (checks: <Name>Config.check.ts)`);
  for (const f of files.filter((x) => /[\\/]pixi[\\/]view[\\/]/.test(x)))
    problems.push(`${rel(f)}: Pixi scenes live in pixi/views/`);
  // models/, api/, config/ and app/ never import this game's pixi/ folder: shared types and data live in models/
  for (const f of sources.filter((x) => /^(models|api|config|app)\//.test(relative(root, x).replaceAll(sep, '/'))))
    for (const spec of importsOf(f))
      if (spec.startsWith('.') && /(^|\/)pixi(\/|$)/.test(spec) && !/^\.\.?\/pixi\/config\/[A-Za-z]+Config$/.test(spec))
        problems.push(`${rel(f)}: imports "${spec}"; keep shared types and data in models/ so this layer stays Pixi-free`);

  for (const file of files.filter((f) => /\.(ts|tsx)$/.test(f))) {
    for (const [, spec] of text(file).matchAll(IMPORT_SPEC)) {
      const target = spec.startsWith('.')
        ? resolve(dirname(file), spec)
        : spec.startsWith('games/')
          ? resolve('src', spec)
          : null;
      if (!target) continue;
      const other = ids.find((o) => o !== id && `${rel(target)}/`.startsWith(`src/games/${o}/`));
      if (other) problems.push(`${rel(file)}: imports game "${other}" (move shared code to src/core)`);
    }
  }

  // 2. no other game's asset paths (e.g. 'accacrash/images/...') and the id matches the folder
  for (const file of files.filter((f) => /\.(ts|tsx)$/.test(f)))
    for (const other of ids.filter((o) => o !== id))
      if (new RegExp(`['"\`]${other}/`).test(text(file)))
        problems.push(`${rel(file)}: uses a path of game "${other}" (move shared assets to public/assets/common)`);
  // 16. the five config files (their contents: scripts/check-configs.ts)
  const missing = CONFIG_FILES.filter((f) => !existsSync(join(root, 'config', f)));
  for (const f of missing) problems.push(`${where}/config/${f}: missing (every game has the five config files)`);
  let meta = null;
  if (!missing.includes('GameConfig.ts'))
    try {
      meta = readGameMeta(id);
    } catch (e) {
      problems.push(e.message);
    }
  if (meta && meta.id !== id) problems.push(`${where}/config/GameConfig.ts: id is "${meta.id}" but the folder is "${id}"`);
  if (index)
    for (const field of ['id', 'title', 'renderer', 'translations'])
      if (!new RegExp(`^\\s*${field}:\\s*gameConfig\\.${field}\\b`, 'm').test(index))
        problems.push(`${where}/app/GameApp.ts: must register ${field}: gameConfig.${field} (config/GameConfig.ts)`);
  if (index && !/^\s*fonts:\s*gameFonts\(assetConfig\)/m.test(index))
    problems.push(`${where}/app/GameApp.ts: must register fonts: gameFonts(assetConfig) (config/AssetConfig.ts)`);

  // 4. definition conventions
  const renderer = meta?.renderer;
  if (index) {
    if (!/loadScreen:/.test(index))
      problems.push(`${where}/app/GameApp.ts: must declare loadScreen: () => import('../views/...')`);
    // the boot is renderer-neutral: a Pixi game brings its own startup hooks
    const startup = /^\s*startup:/m.test(index);
    if (renderer === 'pixi' && !startup)
      problems.push(`${where}/app/GameApp.ts: renderer is 'pixi' but no startup: pixiStartup (pixi/stage/startup)`);
    if (renderer === 'dom' && startup)
      problems.push(`${where}/app/GameApp.ts: renderer is 'dom' but declares startup hooks; a DOM game needs none`);
    for (const [, spec] of index.matchAll(/^import[^;]*?from\s+['"](\.[^'"]*)['"]/gms)) {
      const ok =
        /^\.\.\/api\//.test(spec) ||
        /^\.\.\/pixi\/config\/[A-Za-z]+Config$/.test(spec) ||
        /^\.\.\/config\/(GameConfig|AssetConfig)$/.test(spec);
      if (!ok)
        problems.push(
          `${where}/app/GameApp.ts: imports "${spec}" statically; load screens through loadScreen and keep GameApp.ts to api/, config/GameConfig, config/AssetConfig and pixi/config/*Config files`,
        );
    }
  }
  // 5. DOM games never import Pixi
  if (renderer === 'dom')
    for (const f of sources)
      for (const spec of importsOf(f))
        if (isPixiImport(f, spec))
          problems.push(`${rel(f)}: renderer is 'dom' but imports "${spec}" (set renderer: 'pixi' or remove the import)`);
  // 6. Pixi games mark their critical stage
  if (renderer === 'pixi' && !sources.some((f) => /<PixiStage\b[^>]*\bcritical\b/s.test(text(f))))
    problems.push(`${where}: renderer is 'pixi' but no <PixiStage critical> was found; the loading overlay needs one`);
  // 7. shared layout
  if (!sources.some((f) => /from\s+['"]core\/views\/GameLayout['"]/.test(text(f)) && /<GameLayout\b/.test(text(f))))
    problems.push(`${where}: no screen uses <GameLayout> (core/views/GameLayout)`);
  for (const f of sources)
    if (/querySelector(All)?\([^)]*\.pbf-(layout|play|info)/.test(text(f)))
      problems.push(`${rel(f)}: reaches for GameLayout's CSS classes; use resetLayoutScroll from core/views/layoutScroll`);

  // 9. dictionaries are JSON files in public/assets/<id>/locale/, never TypeScript in the game folder
  for (const f of files.filter((x) => /[\\/]translations[\\/][a-z]{2,3}\.ts$/.test(x)))
    problems.push(`${rel(f)}: dictionaries are JSON (public/assets/${id}/locale/<lang>.json), not TypeScript`);

  // 3. self-checks
  const checksDir = resolve('tests/checks/games', id);
  const selfChecks = existsSync(checksDir) ? walk(checksDir).filter((f) => f.endsWith('.check.ts')) : [];
  if (!selfChecks.includes(join(checksDir, 'api', 'mockServer.check.ts')))
    problems.push(`${where}: missing tests/checks/games/${id}/api/mockServer.check.ts`);
  for (const c of selfChecks) {
    const relPath = rel(c);
    if (!checkScript.includes(relPath)) problems.push(`${relPath}: not listed in the package.json "check" script`);
  }
}

// 8. shared code is independent of games (comments are ignored)
for (const shared of ['src/core', 'src/pixi'])
  for (const f of walk(resolve(shared)).filter((x) => /\.(ts|tsx)$/.test(x))) {
    const code = stripComments(text(f));
    // exempt: translations.check.ts deliberately loads every game's dictionary
    const imports = f.endsWith('.check.ts') ? [] : importsOf(f);
    const intoGames = (spec) =>
      spec.startsWith('games/') || (spec.startsWith('.') && rel(resolve(dirname(f), spec)).startsWith('src/games/'));
    if (imports.some(intoGames)) problems.push(`${rel(f)}: ${shared} imports a game`);
    for (const id of ids)
      if (new RegExp(`\\b${id}\\b`, 'i').test(code)) problems.push(`${rel(f)}: ${shared} names the game "${id}"`);
  }

// 10. src/core never depends on Pixi: a DOM game uses src/core alone.
for (const f of walk(resolve('src/core')).filter((x) => /\.(ts|tsx)$/.test(x)))
  for (const spec of importsOf(f))
    if (isPixiImport(f, spec))
      problems.push(`${rel(f)}: imports "${spec}"; src/core must not depend on Pixi (src/pixi may import src/core)`);

// 11. Spine stays lazy: a static import would pull it into the importer's chunk. `import type` is fine.
const SPINE_RUNTIME_FILE = 'src/pixi/display/SpineRuntime.ts';
const SPINE_IMPORT =
  /(import\s+type\b[^;]*?from\s*|import\s*\(\s*|(?:import|export)\b[^;]*?from\s*|import\s+)['"](@pixi\/spine-pixi|@esotericsoftware\/spine-[^'"]*)['"]/gs;
for (const f of walk(resolve('src')).filter((x) => /\.(ts|tsx)$/.test(x)))
  for (const m of stripComments(text(f)).matchAll(SPINE_IMPORT)) {
    if (/^import\s+type\b/.test(m[1])) continue;
    if (/^import\s*\(/.test(m[1])) {
      if (rel(f) !== SPINE_RUNTIME_FILE)
        problems.push(`${rel(f)}: loads "${m[2]}" itself; only ${SPINE_RUNTIME_FILE} may (use loadSpineRuntime)`);
    } else
      problems.push(
        `${rel(f)}: statically imports "${m[2]}"; Spine loads only through import() in ${SPINE_RUNTIME_FILE}`,
      );
  }

// 12. the removed legacy/ reference copy must not come back as a dependency
for (const f of [...walk(resolve('src')), ...walk(resolve('tests'))].filter((x) => /\.(ts|tsx|mjs)$/.test(x)))
  for (const m of stripComments(text(f)).matchAll(IMPORT_SPEC))
    if (/(^|\/)legacy\//.test(m[1]))
      problems.push(`${rel(f)}: imports "${m[1]}" (legacy code is adapted into src/core or src/pixi, never imported)`);

// 13. enforced by rule 10 (a DOM game can have sound).

// 14. optional services stay lazy: the boot loads core/audio and core/host only through import()
for (const f of walk(resolve('src/core/app')).filter((x) => /\.(ts|tsx)$/.test(x) && !x.endsWith('.check.ts')))
  for (const m of stripComments(text(f)).matchAll(/^\s*import\b([^;]*?)from\s+['"]([^'"]+)['"]/gms)) {
    const isTypeOnly = /^\s*import\s+type\b/.test(m[0]);
    if (/^(core\/(audio|host)\/|(\.\.\/)+(audio|host)\/)/.test(m[2]) && !isTypeOnly)
      problems.push(`${rel(f)}: statically imports "${m[2]}"; optional services load only through import()`);
  }

// 15. the host bridge never posts to every origin
for (const f of walk(resolve('src/core/host')).filter((x) => /\.(ts|tsx)$/.test(x) && !x.endsWith('.check.ts')))
  if (/postMessage\s*\([^)]*['"]\*['"]/.test(stripComments(text(f))))
    problems.push(`${rel(f)}: posts a message to "*"; address the host origin`);

// 17. the backend layer is plain TypeScript: no React, no React-side core code (rule 10 already keeps Pixi out)
for (const f of walk(resolve('src/core/api')).filter((x) => /\.(ts|tsx)$/.test(x)))
  for (const spec of importsOf(f))
    if (/^react(-dom)?(\/|$)/.test(spec) || /^core\/(hooks|views)\//.test(spec) || /(^|\/)(hooks|views)\//.test(spec))
      problems.push(`${rel(f)}: imports "${spec}"; src/core/api must not depend on React or UI code`);

// @game is the running game's entry, wired up only by the app shell
for (const f of walk(resolve('src')).filter((x) => /\.(ts|tsx)$/.test(x)))
  if (
    !['src/main.tsx', 'src/game.d.ts'].includes(rel(f)) &&
    [...stripComments(text(f)).matchAll(IMPORT_SPEC)].some((m) => m[1] === '@game')
  )
    problems.push(`${rel(f)}: imports @game (only src/main.tsx and src/game.d.ts may)`);

if (problems.length) {
  console.error(`check:games found ${problems.length} problem(s):\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.log(`check:games: ok (${ids.join(', ')})`);
