import react from '@vitejs/plugin-react';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, normalizePath, searchForWorkspaceRoot, type HtmlTagDescriptor, type Plugin } from 'vite';

import { assetsRoot, localAssetsRoot } from './scripts/assetsRoot.mjs';
import { readFirstScreenFonts, readGameMeta } from './scripts/gameMeta.mjs';
import { sharedEnglish } from './vite-plugins/sharedEnglish.mjs';
import { thirdPartyNotices } from './vite-plugins/thirdPartyNotices.mjs';

const src = fileURLToPath(new URL('./src', import.meta.url));

/** Games are folders under src/games with an index.ts. */
export const listGames = () => readdirSync(`${src}/games`).filter((d) => existsSync(`${src}/games/${d}/index.ts`));

function gameEntry(id: string | undefined) {
  if (!id || !listGames().includes(id)) {
    throw new Error(`Set GAME_ID to one of: ${listGames().join(', ')} (e.g. npm run dev -- higherlower)`);
  }
  return `${src}/games/${id}/index.ts`;
}

/** Serve and ship the shared assets and the selected game's assets. */
function gameAssets(id: string): Plugin {
  let outDir = '';
  const folders = ['common', id];
  const override = assetsRoot !== localAssetsRoot;
  const fsUrl = encodeURI(normalizePath(assetsRoot)).replaceAll('#', '%23').replaceAll('?', '%3F');
  for (const folder of folders) {
    const dir = resolve(assetsRoot, folder);
    if (!statSync(dir, { throwIfNoEntry: false })?.isDirectory()) throw new Error(`Missing asset folder: ${dir}`);
  }
  return {
    name: 'game-assets',
    configureServer(server) {
      if (!override) return;
      server.middlewares.use((req, res, next) => {
        const url = req.url ?? '';
        if (!url.startsWith('/assets/')) return next();
        const asset = url.slice('/assets/'.length);
        let parts: string[];
        try {
          parts = decodeURIComponent(asset.split('?', 1)[0]).split('/');
        } catch {
          res.statusCode = 400;
          return res.end('Invalid asset URL');
        }
        if (!folders.includes(parts[0]) || parts.some((part) => part === '..' || part.includes('\\'))) {
          res.statusCode = 404;
          return res.end('Asset folder is not part of this game');
        }
        req.url = `/@fs/${fsUrl}/${asset}`;
        return next();
      });
    },
    configResolved: (c) => void (outDir = resolve(c.root, c.build.outDir)),
    writeBundle() {
      for (const folder of folders) {
        const from = resolve(assetsRoot, folder);
        cpSync(from, resolve(outDir, 'assets', folder), {
          recursive: true,
          filter: (path) => basename(path) !== '.gitkeep',
        });
      }
    },
  };
}

/** 8-hex content hash of every shipped asset, keyed by path under the asset root. */
function assetVersions(id: string): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      if (name === '.gitkeep') continue;
      const file = join(dir, name);
      if (statSync(file).isDirectory()) walk(file);
      else
        out[relative(assetsRoot, file).replace(/\\/g, '/')] = createHash('md5')
          .update(readFileSync(file))
          .digest('hex')
          .slice(0, 8);
    }
  };
  for (const folder of ['common', id]) walk(resolve(assetsRoot, folder));
  return out;
}

// Chunks Pixi imports dynamically while creating a WebGL renderer (WebGPU is not used: preference is webgl).
const PIXI_RENDERER_CHUNKS = /^(WebGLRenderer|SharedSystems|colorToUniform|browserAll|webworkerAll)$/;

/** Preload hints in index.html so critical files download as soon as the HTML is parsed, not after the boot runs. */
function startupHints(id: string, versions: Record<string, string>): Plugin {
  const { title, renderer } = readGameMeta(id, `${src}/games`);
  const pixiGame = renderer === 'pixi';
  const gameDir = `/src/games/${id}/`;
  return {
    name: 'startup-hints',
    transformIndexHtml: {
      order: 'post',
      async handler(html, ctx) {
        html = html.replaceAll('%GAME_TITLE%', title);
        const bundle = ctx.bundle;
        if (!bundle) return html; // dev server: no hints needed
        const chunks = Object.values(bundle).filter((c) => c.type === 'chunk');
        const entry = chunks.find((c) => c.isEntry);
        const wanted = new Set<string>();
        const add = (file: string) => {
          if (wanted.has(file)) return;
          wanted.add(file);
          const c = chunks.find((x) => x.fileName === file);
          c?.imports.forEach(add);
        };
        // DOM game: only the screen; the boot's Pixi imports exist in the bundle but never run.
        const isScreen = (file: string) =>
          Object.keys(chunks.find((c) => c.fileName === file)?.modules ?? {}).some((m) =>
            m.replaceAll('\\', '/').includes(gameDir),
          );
        entry?.dynamicImports.filter((f) => pixiGame || isScreen(f)).forEach(add);
        if (pixiGame) chunks.filter((c) => PIXI_RENDERER_CHUNKS.test(c.name)).forEach((c) => add(c.fileName));
        // the entry and its static imports are already loaded by the <script> tag and Vite's own preloads
        if (entry) [entry.fileName, ...entry.imports].forEach((f) => wanted.delete(f));
        // as=style, not rel=stylesheet, so it never blocks the inline loader's first paint
        const css = new Set(
          chunks.filter((c) => wanted.has(c.fileName)).flatMap((c) => [...(c.viteMetadata?.importedCss ?? [])]),
        );
        // Normal priority on purpose: fetchpriority=low on the renderer chunks made Acca Crash ~650 ms slower on Slow 4G.
        const tags: HtmlTagDescriptor[] = [...wanted].map((file) => ({
          tag: 'link',
          attrs: { rel: 'modulepreload', crossorigin: '', href: `./${file}` },
          injectTo: 'head',
        }));
        css.forEach((file) =>
          tags.push({
            tag: 'link',
            attrs: { rel: 'preload', as: 'style', crossorigin: '', href: `./${file}` },
            injectTo: 'head',
          }),
        );
        for (const path of await readFirstScreenFonts(id, `${src}/games`)) {
          const v = versions[path] ? `?v=${versions[path]}` : '';
          tags.push({
            tag: 'link',
            attrs: { rel: 'preload', as: 'font', type: 'font/woff2', crossorigin: '', href: `./assets/${path}${v}` },
            injectTo: 'head',
          });
        }
        return { html, tags };
      },
    },
  };
}

// One game per dev server and per build, chosen by GAME_ID (scripts/dev.mjs, scripts/build.mjs).
export default defineConfig(({ command }) => {
  const id = process.env.GAME_ID ?? '';
  const entry = gameEntry(id);
  const assets = gameAssets(id);
  const versions = command === 'build' ? assetVersions(id) : {};
  return {
    base: './',
    publicDir: command === 'serve' && assetsRoot === localAssetsRoot ? 'public' : false,
    plugins: [sharedEnglish(assetsRoot), react(), assets, startupHints(id, versions), thirdPartyNotices()],
    define: { __ASSET_VERSIONS__: JSON.stringify(versions) },
    resolve: {
      alias: [
        { find: '@game', replacement: entry },
        { find: '@assets', replacement: normalizePath(resolve(assetsRoot, id)) },
        { find: '@common', replacement: normalizePath(resolve(assetsRoot, 'common')) },
        { find: /^(core|pixi|games)\//, replacement: `${src}/$1/` },
      ],
    },
    server: { port: 3100, fs: { allow: [searchForWorkspaceRoot(src), assetsRoot] } },
    // Default chunking on purpose: a manual Pixi chunk pulled in Vite's preload helper, so every game loaded Pixi.
    // BUILD_DIR overrides the output folder (default ../pbf-game-builds/<id>).
    build: { outDir: resolve(process.env.BUILD_DIR ?? '../pbf-game-builds', id ?? ''), emptyOutDir: true },
  };
});
