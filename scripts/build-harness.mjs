// npm run build:harness   Builds the browser harnesses under tests/fixtures into ../pbf-game-builds/<name> (or BUILD_DIR),
// next to the games: spine-harness -> spineharness (tests/e2e/spine.spec.ts) and display-harness -> displayharness
// (tests/e2e/display.spec.ts), audio-harness -> audioharness (tests/e2e/audio.spec.ts), translations-harness -> translationsharness
// (tests/e2e/translations-languages.spec.ts). They are test fixtures, not games: never part of `npm run build` and never shipped.
import react from '@vitejs/plugin-react';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { build } from 'vite';

import { sharedEnglish } from '../vite-plugins/sharedEnglish.mjs';
import { thirdPartyNotices } from '../vite-plugins/thirdPartyNotices.mjs';

const src = resolve('src');

/** Content hashes of a harness's public/assets files, as a game build has them (core/boot/assetUrl adds ?v=). */
function assetVersions(folder) {
  const root = resolve(`tests/fixtures/${folder}/public/assets`);
  const out = {};
  const walk = (dir) => {
    for (const f of readdirSync(dir)) {
      const file = join(dir, f);
      if (statSync(file).isDirectory()) walk(file);
      else
        out[relative(root, file).replaceAll('\\', '/')] = createHash('md5')
          .update(readFileSync(file))
          .digest('hex')
          .slice(0, 8);
    }
  };
  if (existsSync(root)) walk(root);
  return out;
}

for (const [folder, name, pages, dev, versioned] of [
  ['spine-harness', 'spineharness'],
  ['display-harness', 'displayharness'],
  // the same page built as a development build, to test what only a dev build has (the FPS meter; tests/e2e/scroll.spec.ts)
  ['display-harness', 'displayharnessdev', undefined, true],
  ['audio-harness', 'audioharness'],
  // a game page, a host page and a rogue frame: several pages in one build
  ['host-harness', 'hostharness', ['index.html', 'parent.html', 'rogue.html']],
  // a GameBoot page with a test-only second language; asset URLs carry content versions, as in a game build
  ['translations-harness', 'translationsharness', undefined, false, true],
]) {
  const outDir = resolve(process.env.BUILD_DIR ?? '../pbf-game-builds', name);
  await build({
    configFile: false,
    root: `tests/fixtures/${folder}`,
    base: './',
    publicDir: 'public',
    plugins: [sharedEnglish(), react(), thirdPartyNotices()],
    resolve: { alias: [{ find: /^(core|pixi|games)\//, replacement: `${src}/$1/` }] },
    build: {
      outDir,
      emptyOutDir: true,
      ...(pages
        ? {
            rollupOptions: {
              input: Object.fromEntries(
                pages.map((f) => [f.replace('.html', ''), resolve(`tests/fixtures/${folder}`, f)]),
              ),
            },
          }
        : {}),
    },
    define: {
      ...(dev ? { 'import.meta.env.DEV': 'true' } : {}),
      ...(versioned ? { __ASSET_VERSIONS__: JSON.stringify(assetVersions(folder)) } : {}),
    },
    logLevel: 'warn',
  });
  console.log(`built ${outDir}`);
}
