// Last Man Standing: every move in config/StatesConfig.ts is reachable in the real screen, and none is refused
// (a refused move logs a console error, which `watch` reports). The mock decides results, so the test plays game
// weeks until one is won: each loss covers match -> setup (new game), the win covers match -> banked (cash out
// from the result) and banked -> setup.
import { test } from '@playwright/test';

import { dismissIntro, expect, openGame, watch } from './helpers';

test('setup, play, match, cash out from the match result, and a new game', async ({ page }) => {
  test.setTimeout(120_000);
  const seen = watch(page);
  await openGame(page, 'lastmanstanding');
  await dismissIntro(page);

  let losses = 0;
  for (let attempt = 0; attempt < 12; attempt++) {
    // setup -> play
    await page.locator('.lms-setup').waitFor();
    await page.locator('button', { hasText: /^Start for/ }).click();
    await page.locator('.lms-play').waitFor();
    // play -> match
    await page.locator('.lms-play .lms-pick').first().click();
    await expect(page.locator('.lms-actions .pbf-btn').last()).toBeEnabled();
    await page.locator('.lms-actions .pbf-btn').last().click();
    await page.locator('.lms-matchview').waitFor();
    await page.getByRole('button', { name: 'Skip to result' }).click();
    const verdict = page.locator('.verdict');
    await expect(verdict).toBeVisible({ timeout: 20_000 });

    if (await verdict.evaluate((el) => el.classList.contains('lose'))) {
      // match -> setup: a lost game starts again from setup
      losses++;
      await page.getByRole('button', { name: 'New game' }).click();
      continue;
    }

    // match -> banked: cash out straight from the match result
    await page.getByRole('button', { name: /^Cash out/ }).click();
    await expect(page.getByText(/^Cashed out after round \d+/)).toBeVisible(); // the banked view
    // banked -> setup
    await page.getByRole('button', { name: 'New game' }).click();
    await page.locator('.lms-setup').waitFor();
    expect(seen.failed, 'failed requests').toEqual([]);
    expect(seen.messages, 'console errors (a refused state move logs one)').toEqual([]);
    test.info().annotations.push({ type: 'losses before a win', description: String(losses) });
    return;
  }
  throw new Error('no game week was won in 12 attempts');
});
