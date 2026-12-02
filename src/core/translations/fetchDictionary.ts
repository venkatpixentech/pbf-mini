// Browser dictionary fetcher; rejects a missing or broken file so the store falls back to English, not raw keys.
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
