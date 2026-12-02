// Proves the build refuses a game whose declared assets or dictionaries are missing or broken, before Vite runs.
// Each case breaks one file in a temp copy (PBF_ASSETS_ROOT); the build must fail and name it.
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
