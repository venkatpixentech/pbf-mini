// npm run check:games   Structure rules every game must follow (docs/03-GAME-DEVELOPMENT-GUIDE.md).
// 0. the folder name is lowercase letters and digits only, no hyphens or other special characters (e.g. accacrash)  [Portion 1]
// 1. a game is a folder under src/games with an index.ts that default-exports defineGame(...)  [Portion 1]
// 2. it never imports another game's code, CSS or asset paths (shared code belongs in src/core), the `id` in its
//    config/GameConfig.ts matches its folder name, and only src/main.tsx and src/game.d.ts use the @game alias  [Portion 1]
// 3. it has a mock backend self-check (*.check.ts) that `npm run check` actually runs  [Portion 8]
// 4. index.ts declares loadScreen and stays light: it never imports its screen or a scene class (only api/,
//    config/GameConfig, config/AssetConfig and *.config files), so Pixi cannot leak into the boot bundle  [Portion 1]
//    A 'pixi' game (GameConfig renderer) declares startup (pixiStartup), a 'dom' game does not.
// 5. a renderer: 'dom' game never imports pixi.js, @pixi/*, Spine or src/pixi (it would load Pixi silently)  [Portion 4]
// 6. a renderer: 'pixi' game has a <PixiStage critical> (the loading overlay waits for it)  [Portion 4]
// 7. screens are built on the shared GameLayout, and never reach for its CSS classes (use core/ui/GameLayout)  [Portion 3]
// 8. src/core and src/pixi never import a game and never name one (shared code stays independent of games)  [Portion 1]
// 9. translations: index.ts registers translations from gameConfig, and no game keeps a TypeScript dictionary (dictionaries are
//    JSON under public/assets; scripts/check-configs.ts checks each listed language)  [Portion 6]
// 10. src/core never depends on Pixi in any form: no pixi.js, @pixi/*, Spine or src/pixi import, whether static,
//     `import type`, import() or `export ... from`. src/pixi may import src/core, never the reverse. The detector
//     proves itself on planted violations before it runs (a negative test), so a broken pattern fails the check.
// 11. the Spine runtime is never imported statically, and only pixi/wrapper/SpineRuntime.ts may import() it  [Phase 2]
// 12. nothing under src or tests imports legacy/ (the old framework's reference copy, now removed; this keeps it out)  [Phase 3]
// 13. src/core/audio never imports Pixi  [Phase 5] (now covered by 10, which holds for all of src/core)
// 14. the boot never imports core/audio or core/host statically  [Phase 5]
// 15. src/core/host never posts a message to "*"  [Phase 6]
// 16. every game has config/GameConfig.ts, AssetConfig.ts, SoundLoadConfig.ts, StatesConfig.ts and UIConfig.ts, and its
//     index.ts registers id, title and renderer from gameConfig (no literals). What the files contain, and that every
//     declared file exists, is checked by scripts/check-configs.ts (npm run check and npm run build).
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
/** Every module specifier in a file: static, `import type`, import(), `export ... from` and bare imports. */
const importsOf = (file, code = text(file)) => [...stripComments(code).matchAll(IMPORT_SPEC)].map((m) => m[1]);

// The Pixi layer: the pixi.js and @pixi/* packages, the Spine runtime, and src/pixi (by alias or relative path).
const PIXI_DIR = resolve('src/pixi');
const isPixiImport = (file, spec) =>
  /^(pixi\.js$|pixi\/|@pixi\/|@esotericsoftware\/spine-)/.test(spec) ||
  (spec.startsWith('.') && `${resolve(dirname(file), spec)}${sep}`.startsWith(`${PIXI_DIR}${sep}`));

// 10 (negative test). The detector must flag every form of a core -> pixi import, or the boundary check proves nothing.
{
  const probe = resolve('src/core/boot/__probe__.ts');
  const planted = {
    static: "import { PixiStage } from 'pixi/PixiStage';",
    type: "import type { StageAsset } from 'pixi/scene';",
    dynamic: "const m = await import('pixi/preload');",
    reexport: "export { pixiStartup } from 'pixi/startup';",
    star: "export * from 'pixi/scene';",
    relative: "import { warmRenderer } from '../../pixi/warmup';",
    package: "import { Assets } from 'pixi.js';",
    scoped: "import { Button } from '@pixi/ui';",
  };
  for (const [form, line] of Object.entries(planted))
    if (!importsOf(probe, line).some((spec) => isPixiImport(probe, spec)))
      problems.push(`check-games: the core -> pixi detector misses a ${form} import (${line})`);
  const allowed = ["import { assetUrl } from 'core/boot/assetUrl';", "import { x } from './pixiLike';", '// pixi/scene'];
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
  const index = existsSync(indexFile) ? text(indexFile) : '';
  if (!index) problems.push(`${where}: no index.ts (paused or unfinished game)`);
  else if (!/export default defineGame\(/.test(index))
    problems.push(`${where}/index.ts: must \`export default defineGame({...})\``);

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
  // 16. the five config files, the source of truth for the game's settings (their contents: scripts/check-configs.ts)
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
        problems.push(`${where}/index.ts: must register ${field}: gameConfig.${field} (config/GameConfig.ts)`);
    if (!/^\s*fonts:\s*gameFonts\(assetConfig\)/m.test(index))
      problems.push(`${where}/index.ts: must register fonts: gameFonts(assetConfig) (config/AssetConfig.ts)`);

  // 4. definition conventions
  const renderer = meta?.renderer;
  if (index) {
    if (!/loadScreen:/.test(index)) problems.push(`${where}/index.ts: must declare loadScreen: () => import('./...')`);
    // the boot is renderer-neutral: a Pixi game brings its own startup hooks, a DOM game none
    const startup = /^\s*startup:/m.test(index);
    if (renderer === 'pixi' && !startup)
      problems.push(`${where}/index.ts: renderer is 'pixi' but no startup: pixiStartup (pixi/startup)`);
    if (renderer === 'dom' && startup)
      problems.push(`${where}/index.ts: renderer is 'dom' but declares startup hooks; a DOM game needs none`);
    for (const [, spec] of index.matchAll(/^import[^;]*?from\s+['"](\.[^'"]*)['"]/gms)) {
      const ok = /^\.\/api\//.test(spec) || /\.config$/.test(spec) || /^\.\/config\/(GameConfig|AssetConfig)$/.test(spec);
      if (!ok)
        problems.push(
          `${where}/index.ts: imports "${spec}" statically; load screens through loadScreen and keep index.ts to api/, config/GameConfig, config/AssetConfig and *.config files`,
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
  if (!sources.some((f) => /from\s+['"]core\/ui\/GameLayout['"]/.test(text(f)) && /<GameLayout\b/.test(text(f))))
    problems.push(`${where}: no screen uses <GameLayout> (core/ui/GameLayout)`);
  for (const f of sources)
    if (/querySelector(All)?\([^)]*\.pbf-(layout|play|info)/.test(text(f)))
      problems.push(`${rel(f)}: reaches for GameLayout's CSS classes; use resetLayoutScroll from core/ui/layoutScroll`);

  // 9. dictionaries are JSON files in public/assets/<id>/locale/, never TypeScript in the game folder
  for (const f of files.filter((x) => /[\\/]translations[\\/][a-z]{2,3}\.ts$/.test(x)))
    problems.push(`${rel(f)}: dictionaries are JSON (public/assets/${id}/locale/<lang>.json), not TypeScript`);

  // 3. self-checks
  const selfChecks = files.filter((f) => f.endsWith('.check.ts'));
  if (!selfChecks.length) problems.push(`${where}: no *.check.ts self-check for its mock backend`);
  for (const c of selfChecks) {
    const relPath = rel(c);
    if (!checkScript.includes(relPath)) problems.push(`${relPath}: not listed in the package.json "check" script`);
  }
}

// 8. shared code is independent of games: src/core and src/pixi (comments are ignored)
for (const shared of ['src/core', 'src/pixi'])
  for (const f of walk(resolve(shared)).filter((x) => /\.(ts|tsx)$/.test(x))) {
    const code = stripComments(text(f));
    // self-checks (*.check.ts) are exempt: translations.check.ts deliberately loads every game's dictionary
    const imports = f.endsWith('.check.ts') ? [] : importsOf(f);
    const intoGames = (spec) =>
      spec.startsWith('games/') || (spec.startsWith('.') && rel(resolve(dirname(f), spec)).startsWith('src/games/'));
    if (imports.some(intoGames)) problems.push(`${rel(f)}: ${shared} imports a game`);
    for (const id of ids)
      if (new RegExp(`\\b${id}\\b`, 'i').test(code)) problems.push(`${rel(f)}: ${shared} names the game "${id}"`);
  }

// 10. src/core never depends on Pixi, in any form (the detector proved itself above). A React-only game uses
// src/core alone; a Pixi game's own startup hooks (pixi/startup) load the renderer through import().
for (const f of walk(resolve('src/core')).filter((x) => /\.(ts|tsx)$/.test(x)))
  for (const spec of importsOf(f))
    if (isPixiImport(f, spec))
      problems.push(`${rel(f)}: imports "${spec}"; src/core must not depend on Pixi (src/pixi may import src/core)`);

// 11. the Spine runtime is lazy: nothing imports it statically (that would put it in the importer's chunk, and the boot
// chunk for a boot file), and only src/pixi/wrapper/SpineRuntime.ts may load it, through import(). `import type` is fine.
const SPINE_RUNTIME_FILE = 'src/pixi/wrapper/SpineRuntime.ts';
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

// 12. nothing under src or tests imports legacy/ (the old framework's reference copy was removed; it must not come back as a dependency)
for (const f of [...walk(resolve('src')), ...walk(resolve('tests'))].filter((x) => /\.(ts|tsx|mjs)$/.test(x)))
  for (const m of stripComments(text(f)).matchAll(IMPORT_SPEC))
    if (/(^|\/)legacy\//.test(m[1]))
      problems.push(`${rel(f)}: imports "${m[1]}" (legacy code is adapted into src/core or src/pixi, never imported)`);

// 13. src/core/audio is renderer-independent (a DOM game can have sound): enforced by rule 10 for all of src/core.

// 14. optional services are lazy: the boot never imports core/audio or core/host statically (only through import())  [Phase 5]
for (const f of walk(resolve('src/core/boot')).filter((x) => /\.(ts|tsx)$/.test(x) && !x.endsWith('.check.ts')))
  for (const m of stripComments(text(f)).matchAll(/^\s*import\b([^;]*?)from\s+['"]([^'"]+)['"]/gms)) {
    const isTypeOnly = /^\s*import\s+type\b/.test(m[0]);
    if (/^(core\/(audio|host)\/|(\.\.\/)+(audio|host)\/)/.test(m[2]) && !isTypeOnly)
      problems.push(`${rel(f)}: statically imports "${m[2]}"; optional services load only through import()`);
  }

// 15. the host bridge never posts to every origin: no postMessage with a "*" target anywhere in src/core/host  [Phase 6]
for (const f of walk(resolve('src/core/host')).filter((x) => /\.(ts|tsx)$/.test(x) && !x.endsWith('.check.ts')))
  if (/postMessage\s*\([^)]*['"]\*['"]/.test(stripComments(text(f))))
    problems.push(`${rel(f)}: posts a message to "*"; address the host origin`);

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
