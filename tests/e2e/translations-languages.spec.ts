// Translations from public/assets (docs/08-TRANSLATIONS.md), on production builds served from game subfolders:
// - a real game fetches its own English with a content-versioned URL under its subfolder, and shared English is built in
// - the translation harness (tests/fixtures/translations-harness: a GameBoot page with the test-only language `zz`) loads a
//   second language, relabels React and Pixi text live, falls back to English (keeping the game's English) when a
//   fetch fails, and keeps the latest switch when an older one answers late
import { type Page, test } from '@playwright/test';

import { expect, openGame, watch } from './helpers';

const VERSIONED = /\?v=[0-9a-f]{8}$/;

/** Captures every Pixi Application through Pixi's own init hook, so the test can read canvas text. */
const captureApps = () => {
  (window as unknown as { __apps: unknown[] }).__apps = [];
  (globalThis as unknown as { __PIXI_APP_INIT__: (app: unknown) => void }).__PIXI_APP_INIT__ = (app) =>
    (window as unknown as { __apps: unknown[] }).__apps.push(app);
};
const canvasTexts = (page: Page) =>
  page.evaluate(() => {
    type Node = { children?: Node[]; text?: unknown };
    const app = (window as unknown as { __apps: Array<{ stage: Node }> }).__apps[0];
    const out: string[] = [];
    const walk = (n: Node) => {
      if (typeof n.text === 'string') out.push(n.text);
      n.children?.forEach(walk);
    };
    walk(app.stage);
    return out;
  });

/** Opens the harness and waits until it is playable (the critical Pixi stage has drawn). */
async function openHarness(page: Page, query = '') {
  await page.addInitScript(captureApps);
  await page.goto(`/translationsharness/${query}`);
  await page.waitForFunction(() => performance.getEntriesByName('pbf:playable').length > 0, null, { timeout: 15_000 });
}
const shown = async (page: Page) => ({
  game: await page.locator('[data-probe=game]').textContent(),
  core: await page.locator('[data-probe=core]').textContent(),
  canvas: (await canvasTexts(page)).join('|'),
  lang: await page.evaluate(() => document.documentElement.lang),
});
const ENGLISH = { game: 'Hello Sam', core: 'Reload', canvas: 'Canvas text', lang: 'en' };
const TEST_LANGUAGE = { game: 'ZZ hello Sam', core: 'ZZ reload', canvas: 'ZZ canvas text', lang: 'zz' };

test('a game fetches its English from its subfolder with a versioned URL; shared English is built in', async ({
  page,
}) => {
  const requests: string[] = [];
  page.on('request', (r) => requests.push(new URL(r.url()).pathname + new URL(r.url()).search));
  const seen = watch(page);
  await openGame(page, 'higherlower');
  const dictionaries = requests.filter((u) => u.includes('/locale/'));
  expect(dictionaries).toHaveLength(1);
  expect(dictionaries[0]).toMatch(/^\/higherlower\/assets\/higherlower\/locale\/en\.json\?v=[0-9a-f]{8}$/);
  expect(seen.failed).toEqual([]);
  expect(seen.messages).toEqual([]);
});

test('a second language: versioned files from the subfolder, React and Pixi text, live switching both ways', async ({
  page,
}) => {
  const requests: string[] = [];
  page.on('request', (r) => requests.push(new URL(r.url()).pathname + new URL(r.url()).search));
  const seen = watch(page);
  await openHarness(page, '?lang=ZZ-test'); // normalised to zz
  await expect.poll(() => shown(page)).toEqual(TEST_LANGUAGE);
  const dictionaries = requests.filter((u) => u.includes('/locale/'));
  for (const file of [
    'common/locale/zz.json',
    'translationsprobe/locale/zz.json',
    'translationsprobe/locale/en.json',
  ]) {
    const hit = dictionaries.find((u) => u.startsWith(`/translationsharness/assets/${file}`));
    expect(hit, `${file} is fetched from the subfolder`).toBeTruthy();
    expect(hit).toMatch(VERSIONED);
  }
  expect(
    dictionaries.some((u) => u.includes('common/locale/en.json')),
    'shared English is never fetched',
  ).toBe(false);
  // shared keys the test language does not translate fall back to English
  expect(await page.evaluate(() => document.title)).toBe('Translation harness');

  // live switch (as PBF passes it: the language in the hash), no reload, React and Pixi relabelled
  const navigations: string[] = [];
  page.on('framenavigated', (f) => navigations.push(f.url()));
  await page.evaluate(() => (location.hash = '#/home?lang=en'));
  await expect.poll(() => shown(page)).toEqual(ENGLISH);
  await page.evaluate(() => (location.hash = '#/home?lang=zz'));
  await expect.poll(() => shown(page)).toEqual(TEST_LANGUAGE);
  expect(
    navigations.filter((u) => !u.includes('#')),
    'no reload',
  ).toEqual([]);
  expect(seen.failed).toEqual([]);
  expect(seen.messages).toEqual([]);
});

test("a failed fetch falls back to English and keeps the game's English", async ({ page }) => {
  await page.route('**/translationsprobe/locale/zz.json*', (route) => route.abort());
  await openHarness(page, '?lang=zz');
  await expect.poll(() => shown(page)).toEqual(ENGLISH);
  // once the file is reachable again, switching to the language works without a reload
  await page.unroute('**/translationsprobe/locale/zz.json*');
  await page.evaluate(() => (location.hash = '#/home?lang=zz'));
  await expect.poll(() => shown(page)).toEqual(TEST_LANGUAGE);
});

test('a broken dictionary falls back to English instead of showing keys', async ({ page }) => {
  await page.route('**/common/locale/zz.json*', (route) =>
    route.fulfill({ contentType: 'application/json', body: JSON.stringify({ reload: 7 }) }),
  );
  await openHarness(page, '?lang=zz');
  await expect.poll(() => shown(page)).toEqual(ENGLISH);
});

test('the latest switch wins: a slow language that answers after a newer switch is not applied', async ({ page }) => {
  await openHarness(page);
  await expect.poll(() => shown(page)).toEqual(ENGLISH);
  let release: () => void = () => {};
  const held = new Promise<void>((done) => (release = done));
  await page.route('**/translationsprobe/locale/zz.json*', async (route) => {
    await held;
    await route.continue();
  });
  await page.evaluate(() => (location.hash = '#/home?lang=zz')); // slow: its game file is held back
  await page.evaluate(() => (location.hash = '#/home?lang=en')); // newer
  await expect.poll(() => shown(page)).toEqual(ENGLISH);
  release();
  await page.waitForResponse('**/translationsprobe/locale/zz.json*');
  await page.waitForTimeout(300); // let the late answer reach the store
  expect(await shown(page)).toEqual(ENGLISH);
});
