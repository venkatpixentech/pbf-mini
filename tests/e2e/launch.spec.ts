// Launch parameters (src/core/boot/launchParams.ts): the session token is removed from the address bar (query and
// hash) as soon as the game reads it, every other parameter and the hash path stay, and later hash changes (a language
// switch) are still read. The token kept in memory is covered by launchParams.check.ts.
import { test } from '@playwright/test';

import { expect, GAMES, openGame, watch } from './helpers';

for (const game of GAMES) {
  test(`${game.id}: the launch token is removed from the URL, other parameters kept`, async ({ page }) => {
    const seen = watch(page);
    await openGame(page, game.id, '?token=q-secret&lang=en&fps=0#/home?token=h-secret&currency=GBP');
    const url = new URL(page.url());
    expect(url.href, 'no token anywhere in the URL').not.toContain('secret');
    expect(url.searchParams.get('lang')).toBe('en');
    expect(url.searchParams.get('fps')).toBe('0');
    expect(url.hash).toBe('#/home?currency=GBP');
    const plain = await page.context().newPage();
    await openGame(plain, game.id, '?lang=en');
    const historyLength = (p: typeof page) => p.evaluate(() => history.length);
    expect(await historyLength(page), 'replaced, not a new history entry').toBe(await historyLength(plain));
    await plain.close();

    // a later hash change (how operators switch language) is still read; a token appearing later is removed too
    await page.evaluate(() => (location.hash = '#/home?lang=de&token=late-secret'));
    await expect.poll(() => page.url()).not.toContain('secret');
    expect(new URL(page.url()).hash).toBe('#/home?lang=de');
    expect(await page.evaluate(() => document.documentElement.lang)).toBe('en'); // de has no dictionary: English
    await expect(page.locator('.pbf-layout')).toBeVisible();
    expect(seen.failed).toEqual([]);
    expect(seen.messages).toEqual([]);
  });
}
