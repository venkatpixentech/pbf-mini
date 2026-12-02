// Proves the build refuses a game whose declared assets or dictionaries are missing or broken, before Vite runs.
// Each case changes a temp asset root (ASSETS_ROOT); the build must fail and name the problem.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const cases = [
  { game: 'accacrash', remove: 'common/images/countryIcons/BrazilIcon.svg' },
  { game: 'higherlower', remove: 'higherlower/images/badges.png' },
  { game: 'higherlower', remove: 'higherlower/locale/en.json' },
  { game: 'accacrash', remove: 'accacrash/locale/en.json', write: (d) => ({ ...d, [Object.keys(d)[0]]: 5 }) },
  { game: 'lastmanstanding', remove: 'lastmanstanding/: asset folder is missing', missingFolder: true },
  {
    game: 'higherlower',
    remove: 'higherlower/icon/attack.svg: duplicates common/icon/attack.svg',
    copy: ['common/icon/attack.svg', 'higherlower/icon/attack.svg'],
  },
  {
    game: 'lastmanstanding',
    remove: 'lastmanstanding/locale/: has dictionaries but GameConfig translations.gameText is false',
    copy: ['common/locale/en.json', 'lastmanstanding/locale/en.json'],
  },
];

for (const { game, remove, write, missingFolder, copy } of cases) {
  const root = mkdtempSync(join(tmpdir(), 'pbf-assets-'));
  try {
    cpSync('public/assets', root, { recursive: true });
    if (missingFolder) renameSync(join(root, game), join(root, 'unused'));
    else if (copy) cpSync(join(root, copy[0]), join(root, copy[1]));
    else if (write) {
      const file = join(root, remove);
      writeFileSync(file, JSON.stringify(write(JSON.parse(readFileSync(file, 'utf8')))));
    } else rmSync(join(root, remove));
    const r = spawnSync(process.execPath, ['scripts/build.mjs', game], {
      encoding: 'utf8',
      env: { ...process.env, ASSETS_ROOT: root, BUILD_DIR: join(root, 'builds') },
    });
    const output = `${r.stdout}${r.stderr}`;
    assert.notEqual(r.status, 0, `${game}: the build must fail after changing its assets`);
    assert.match(output, new RegExp(remove.replaceAll('.', '\\.')), `${game}: the failure must name ${remove}`);
    assert.doesNotMatch(output, /=== /, `${game}: Vite must not start`);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

console.log('build-assets.check: ok (missing folders, missing files, invalid dictionaries and duplicate assets stop the build)');
