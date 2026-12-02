// Bundle the active asset root's English dictionary for offline error screens.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { localAssetsRoot } from '../scripts/assetsRoot.mjs';

const DICTIONARY = 'common/locale/en.json';
const LOCAL = resolve(localAssetsRoot, DICTIONARY).replaceAll('\\', '/');
const ID = '\0pbf-shared-english';

export function sharedEnglish(root = localAssetsRoot) {
  const file = resolve(root, DICTIONARY);
  return {
    name: 'pbf-shared-english',
    enforce: 'pre',
    async resolveId(source, importer) {
      if (!source.endsWith('assets/common/locale/en.json') || !importer) return null;
      const target = resolve(importer, '..', source).replaceAll('\\', '/');
      return target === LOCAL ? ID : null;
    },
    load(id) {
      if (id !== ID) return null;
      this.addWatchFile(file);
      return `export default ${JSON.stringify(JSON.parse(readFileSync(file, 'utf8')))};`;
    },
  };
}
