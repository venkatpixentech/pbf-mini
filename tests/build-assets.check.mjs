// node tests/build-assets.check.mjs   (part of npm run check)
// Proves the build refuses a game whose declared files are missing or broken, before Vite runs:
//   1. a file AssetConfig declares directly (a flag SVG Acca Crash shows in its scorer cards)
//   2. a file only a declared JSON atlas names (Higher or Lower's badges.json -> badges.png)
//   3. a dictionary a listed language needs (Higher or Lower's own English text)
//   4. a dictionary that is not valid (a number where Acca Crash's English needs text)
// Each case copies the assets to a temp folder, removes or breaks that one file and runs `npm run build` for the game
// against it (PBF_ASSETS_ROOT). The build must exit non-zero and name the file; nothing reaches the real build folder.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const cases = [
  { game: 'accacrash', remove: 'common/images/countryIcons/BrazilIcon.svg' },
  { game: 'higherlower', remove: 'higherlower/images/badges.png' },
  { game: 'higherlower', remove: 'higherlower/locale/en.json' },
  { game: 'accacrash', remove: 'accacrash/locale/en.json', write: (d) => ({ ...d, [Object.keys(d)[0]]: 5 }) },
];

for (const { game, remove, write } of cases) {
  const root = mkdtempSync(join(tmpdir(), 'pbf-assets-'));
  try {
    cpSync('public/assets', root, { recursive: true });
    if (write) {
      const file = join(root, remove);
      writeFileSync(file, JSON.stringify(write(JSON.parse(readFileSync(file, 'utf8')))));
    } else rmSync(join(root, remove));
    const r = spawnSync(process.execPath, ['scripts/build.mjs', game], {
      encoding: 'utf8',
      env: { ...process.env, PBF_ASSETS_ROOT: root, BUILD_DIR: join(root, 'builds') },
    });
    const output = `${r.stdout}${r.stderr}`;
    assert.notEqual(r.status, 0, `${game}: the build must fail with ${remove} ${write ? 'broken' : 'missing'}`);
    assert.match(output, new RegExp(remove.replaceAll('.', '\\.')), `${game}: the failure must name ${remove}`);
    assert.doesNotMatch(output, /=== /, `${game}: Vite must not start`);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

console.log('build-assets.check: ok (a missing declared file, atlas image or dictionary, or an invalid dictionary, stops the build)');
