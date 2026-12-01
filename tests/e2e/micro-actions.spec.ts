// Micro frame (200 x 200): the essential actions of every game can be completed, and a resize keeps the round and
// the player's selections.
import { type Page, test } from '@playwright/test';

import { dismissIntro, expect, openGame, type GameId } from './helpers';

const SMALL = { width: 200, height: 200 };
const LARGE = { width: 390, height: 844 };

async function open(page: Page, id: GameId) {
  await page.setViewportSize(SMALL);
  await openGame(page, id);
  await dismissIntro(page);
}

/** Acca Crash: waits for a betting phase (both Bet buttons enabled). */
async function waitForBetting(page: Page) {
  await page.locator('.acca-panel .pbf-btn', { hasText: /^Bet/ }).first().waitFor({ timeout: 30_000 });
}

const inFrame = async (page: Page, selector: string) => {
  const box = await page.locator(selector).first().boundingBox();
  expect(box, `${selector} is rendered`).not.toBeNull();
  expect(box!.y + box!.height, `${selector} bottom inside the frame`).toBeLessThanOrEqual(SMALL.height + 1);
  expect(box!.x + box!.width, `${selector} right inside the frame`).toBeLessThanOrEqual(SMALL.width + 1);
};

test('accacrash 200x200: stake and Auto sit behind the settings button and work', async ({ browser }) => {
  const context = await browser.newContext({ viewport: SMALL, hasTouch: true });
  const page = await context.newPage();
  await open(page, 'accacrash');
  await waitForBetting(page);

  const panelA = page.locator('.acca-panel').nth(0);
  const panelB = page.locator('.acca-panel').nth(1);
  await expect(panelA.locator('.acca-panel-head span')).toHaveText('£1.00');

  await panelA.getByRole('button', { name: 'Bet settings A' }).click();
  await expect(panelA).toHaveAttribute('data-settings', 'open');
  await panelA.getByRole('button', { name: 'Raise stake' }).click();
  await panelA.locator('.acca-switch').click();
  await panelA.getByRole('button', { name: 'Bet settings A' }).click(); // closes (shows the tick)
  await expect(panelA).toHaveAttribute('data-settings', 'closed');
  await expect(panelA.locator('.acca-panel-head span')).toHaveText(/£2\.00 · \d+(\.\d+)?x/);
  await expect(panelB.locator('.acca-panel-head span')).toHaveText('£1.00'); // B untouched
  await inFrame(page, '.acca-panel .pbf-btn');
  await context.close();
});

test('accacrash 200x200: both live bets keep their cash-out buttons reachable', async ({ browser }) => {
  const context = await browser.newContext({ viewport: SMALL, hasTouch: true });
  const page = await context.newPage();
  await open(page, 'accacrash');
  await waitForBetting(page);

  const bets = page.locator('.acca-panel .pbf-btn', { hasText: /^Bet/ });
  await bets.first().click();
  await page.locator('.acca-panel').nth(1).locator('.pbf-btn', { hasText: /^Bet/ }).click();
  await expect(page.locator('.acca-panel .pbf-btn', { hasText: /^Cancel/ })).toHaveCount(2);

  // round starts: both panels offer Cash out at once, inside the frame
  const cash = page.locator('.acca-panel .pbf-btn', { hasText: /^Cash out/ });
  await expect(cash).toHaveCount(2, { timeout: 30_000 });
  for (const i of [0, 1]) {
    const box = await cash.nth(i).boundingBox();
    expect(box!.y + box!.height).toBeLessThanOrEqual(SMALL.height + 1);
    expect(box!.x + box!.width).toBeLessThanOrEqual(SMALL.width + 1);
    expect(box!.height).toBeGreaterThanOrEqual(28);
  }
  // cash out the first while the second stays live (unless the round already crashed)
  await cash
    .first()
    .click({ timeout: 5_000 })
    .catch(() => undefined);
  await expect(page.locator('.acca-result')).not.toHaveCount(0, { timeout: 30_000 });
  await context.close();
});

test('accacrash 200x200: resizing keeps the stake, Auto and an open settings view', async ({ browser }) => {
  const context = await browser.newContext({ viewport: SMALL, hasTouch: true });
  const page = await context.newPage();
  await open(page, 'accacrash');
  await waitForBetting(page);

  const panelA = page.locator('.acca-panel').nth(0);
  await panelA.getByRole('button', { name: 'Bet settings A' }).click();
  await panelA.getByRole('button', { name: 'Raise stake' }).click();
  await panelA.locator('.acca-switch').click();

  await page.setViewportSize(LARGE);
  await expect(page.locator('.acca-panel').nth(0).locator('.acca-stepper b')).toHaveText('£2.00');
  await expect(page.locator('.acca-panel').nth(0).locator('.acca-switch input')).toBeChecked();
  await page.setViewportSize(SMALL);
  await expect(panelA).toHaveAttribute('data-settings', 'open');
  await expect(panelA.locator('.acca-stepper b')).toHaveText('£2.00');
  await expect(panelA.locator('.acca-switch input')).toBeChecked();
  await context.close();
});

test('higherlower 200x200: both directions can be picked', async ({ browser }) => {
  const context = await browser.newContext({ viewport: SMALL, hasTouch: true });
  const page = await context.newPage();
  await open(page, 'higherlower');
  const up = page.locator('.hol-markets button.up:not([disabled])').first();
  const down = page.locator('.hol-markets button.down:not([disabled])').first();
  await inFrame(page, '.hol-markets button.up');
  await inFrame(page, '.hol-markets button.down');
  await up.click();
  await expect(up).toHaveAttribute('aria-pressed', 'true');
  await down.click();
  await expect(down).toHaveAttribute('aria-pressed', 'true');
  // the choice survives a resize
  await page.setViewportSize(LARGE);
  await page.setViewportSize(SMALL);
  await expect(down).toHaveAttribute('aria-pressed', 'true');
  await context.close();
});

test('lastmanstanding 200x200: pick a team and play the game week', async ({ browser }) => {
  const context = await browser.newContext({ viewport: SMALL, hasTouch: true });
  const page = await context.newPage();
  await open(page, 'lastmanstanding');
  await page.locator('button', { hasText: /^Start for/ }).click();
  await page.locator('.lms-play').waitFor();
  const play = page.locator('.lms-actions .pbf-btn').last();
  await inFrame(page, '.lms-actions');
  await expect(play).toBeDisabled();
  await page.locator('.lms-play .lms-pick').first().click(); // scrolls inside the stage
  await expect(play).toBeEnabled();
  // the pick survives a resize
  await page.setViewportSize(LARGE);
  await page.setViewportSize(SMALL);
  await expect(page.locator('.lms-actions .pbf-btn').last()).toBeEnabled();
  await page.locator('.lms-actions .pbf-btn').last().click();
  await expect(page.locator('.lms-matchview, .lms-match').first()).toBeVisible({ timeout: 20_000 });
  await context.close();
});
