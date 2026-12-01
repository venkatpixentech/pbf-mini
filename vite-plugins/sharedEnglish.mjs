// Shared English (public/assets/common/locale/en.json) is the one source of the shared text, and it is also built into the
// boot bundle so loading and error screens have text when nothing can be fetched. core/translations/index.ts imports the file
// directly (Node runs it that way in npm run check). Vite treats files in public/ as static and warns when JavaScript
// imports one, so this plugin resolves that import to its own module with the file's contents, in dev and in builds.
// In dev the module reloads when the file changes.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const FILE = resolve('public/assets/common/locale/en.json').replaceAll('\\', '/');
const ID = '\0pbf-shared-english';

export function sharedEnglish() {
  return {
    name: 'pbf-shared-english',
    enforce: 'pre',
    async resolveId(source, importer) {
      if (!source.endsWith('assets/common/locale/en.json') || !importer) return null;
      const target = resolve(importer, '..', source).replaceAll('\\', '/');
      return target === FILE ? ID : null;
    },
    load(id) {
      if (id !== ID) return null;
      this.addWatchFile(FILE);
      return `export default ${JSON.stringify(JSON.parse(readFileSync(FILE, 'utf8')))};`;
    },
  };
}
