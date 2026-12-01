// Browser side of the translation loader: fetches public/assets/<folder>/locale/<lang>.json through assetUrl (valid
// from any deployment path, with the content-hash version), and rejects a file that is missing or broken, so the
// store falls back to English instead of showing raw keys.
import { assetUrl } from 'core/boot/assetUrl';

import { dictionaryProblems } from './dictionary';
import type { Dictionary, DictionaryFetcher } from './index';

export const fetchDictionary: DictionaryFetcher = async (folder, lang) => {
  const path = `${folder}/locale/${lang}.json`;
  const response = await fetch(assetUrl(path));
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
  const dict: unknown = await response.json();
  const problems = dictionaryProblems(dict, path);
  if (problems.length) throw new Error(problems.join('; '));
  return dict as Dictionary;
};
