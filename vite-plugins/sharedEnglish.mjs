// Bundles public/assets/common/locale/en.json so error screens have text offline. Vite warns when JavaScript
// imports a public/ file, so this resolves that import to a module with the file's contents.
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
