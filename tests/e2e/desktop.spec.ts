// Laptop and desktop layout (styles.css "wide tier", each game's wide block): with mouse and keyboard input, every game
// fills the whole window (no side gaps, unless a host sets --pbf-desktop-max), puts the header across the top, the stage on the left and the controls
// beside it, keeps its primary actions on screen through a round, keeps dialogs readable, and keeps the round and the
// player's choices when the window moves between the wide and the compact layout. A narrow operator iframe in a
// desktop browser keeps the compact layout (the layout follows the game frame, not the window).
import { type Browser, type Page, test } from '@playwright/test';

import { dismissIntro, expect, GAMES, type GameId, openGame, watch } from './helpers';

const DESKTOP = [
  { width: 1280, height: 720 },
  { width: 1366, height: 768 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
  { width: 2560, height: 1440 },
];
const PHONE = { width: 390, height: 844 };

async function desktop(browser: Browser, size: { width: number; height: number }) {
  const context = await browser.newContext({ viewport: size }); // desktop input: mouse and keyboard, no touch
  return { context, page: await context.newPage() };
}

/** Boxes of the layout slots and frame, plus overflow. */
const slots = (page: Page) =>
  page.evaluate(() => {
    const box = (s: string) => {
      const r = document.querySelector(s)?.getBoundingClientRect();
      return r
        ? { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }
        : null;
    };
    return {
      frame: box('.app-frame')!,
      head: box('.pbf-play-head')!,
      stage: box('.pbf-play-stage')!,
      controls: box('.pbf-play-controls')!,
      overflowX: document.documentElement.scrollWidth > innerWidth,
      vw: innerWidth,
      vh: innerHeight,
    };
  });

/** Every element matching selector is visible and fully inside the viewport. */
async function onScreen(page: Page, selector: string) {
  const all = page.locator(selector);
  const count = await all.count();
  expect(count, `${selector} found`).toBeGreaterThan(0);
  const { vw, vh } = await page.evaluate(() => ({ vw: innerWidth, vh: innerHeight }));
  for (let i = 0; i < count; i++) {
    const b = await all.nth(i).boundingBox();
    expect(b, `${selector} #${i} rendered`).not.toBeNull();
    expect(b!.x, `${selector} #${i} left`).toBeGreaterThanOrEqual(-1);
    expect(b!.y, `${selector} #${i} top`).toBeGreaterThanOrEqual(-1);
    expect(b!.x + b!.width, `${selector} #${i} right`).toBeLessThanOrEqual(vw + 1);
    expect(b!.y + b!.height, `${selector} #${i} bottom`).toBeLessThanOrEqual(vh + 1);
  }
}

async function expectWide(page: Page) {
  const s = await slots(page);
  expect(s.frame.width, 'the frame fills the window: no side gaps').toBeCloseTo(s.vw, 0);
  expect(s.head.width, 'header across the frame').toBeGreaterThan(s.frame.width * 0.9);
  expect(s.controls.left, 'controls beside the stage').toBeGreaterThanOrEqual(s.stage.right);
  expect(s.stage.top, 'stage and controls start under the header').toBeGreaterThanOrEqual(s.head.bottom);
  expect(s.stage.width, 'the stage gets most of the width').toBeGreaterThan(s.frame.width * 0.5);
  expect(s.stage.bottom, 'stage inside the window').toBeLessThanOrEqual(s.vh + 1);
  expect(s.overflowX, 'no horizontal overflow').toBe(false);
}

async function expectCompact(page: Page) {
  const s = await slots(page);
  expect(s.controls.top, 'controls under the stage').toBeGreaterThanOrEqual(s.stage.bottom - 1);
  expect(s.overflowX).toBe(false);
}

const primary: Record<GameId, string> = {
  accacrash: '.acca-panel .acca-action .pbf-btn',
  higherlower: '.hol-markets button',
  lastmanstanding: 'button:has-text("Start for")',
};

for (const size of DESKTOP) {
  for (const game of GAMES) {
    test(`${game.id} at ${size.width}x${size.height}: wide layout, primary actions on screen`, async ({ browser }) => {
      const { context, page } = await desktop(browser, size);
      const seen = watch(page);
      await openGame(page, game.id);
      await dismissIntro(page);
      await expectWide(page);
      await onScreen(page, primary[game.id]);
      await expect(page.locator('.app-shell')).toHaveCSS('background-image', 'none');
      expect(seen.messages).toEqual([]);
      await context.close();
    });
  }
}

test('accacrash 1280x720: both live bets keep their cash-out buttons on screen', async ({ browser }) => {
  const { context, page } = await desktop(browser, DESKTOP[0]);
  await openGame(page, 'accacrash');
  await dismissIntro(page);
  const panels = page.locator('.acca-panel');
  await panels.nth(0).locator('.pbf-btn', { hasText: /^Bet/ }).waitFor({ timeout: 30_000 });
  await onScreen(page, '.acca-panel .stake-chips button'); // quick stakes shown on laptops
  await panels.nth(0).locator('.pbf-btn', { hasText: /^Bet/ }).click();
  await panels.nth(1).locator('.pbf-btn', { hasText: /^Bet/ }).click();
  const cash = page.locator('.acca-panel .pbf-btn', { hasText: /^Cash out/ });
  await expect(cash).toHaveCount(2, { timeout: 30_000 });
  await onScreen(page, '.acca-panel .pbf-btn.coin');
  await expectWide(page);
  // the other-players tabs (a menu in the info column) switch and stay inside the frame
  await page.getByRole('tab', { name: 'Top' }).click();
  await expect(page.getByRole('tab', { name: 'Top' })).toHaveAttribute('aria-selected', 'true');
  await onScreen(page, '.acca-crowd-tabs');
  await context.close();
});

test('higherlower 1366x768: a round with the mouse, cards and actions side by side', async ({ browser }) => {
  const { context, page } = await desktop(browser, DESKTOP[1]);
  await openGame(page, 'higherlower');
  await dismissIntro(page);
  await onScreen(page, '.hol-stake button'); // stake grouped with the markets beside the cards
  const up = page.locator('.hol-markets button.up:not([disabled])').first();
  await up.click();
  await expect(up).toHaveAttribute('aria-pressed', 'true');
  await onScreen(page, '.hol-markets button');
  await expectWide(page);
  // the reveal plays and the next round's markets come back, still beside the cards
  await expect(page.locator('.hol-markets button:not([disabled])').first()).toBeVisible({ timeout: 20_000 });
  await onScreen(page, '.hol-markets button');
  await context.close();
});

test('lastmanstanding 1440x900: pick, play the game week, and the result actions stay on screen', async ({
  browser,
}) => {
  const { context, page } = await desktop(browser, DESKTOP[2]);
  await openGame(page, 'lastmanstanding');
  await dismissIntro(page);
  await page.locator('button', { hasText: /^Start for/ }).click();
  await page.locator('.lms-play').waitFor();
  await expectWide(page);
  const columns = await page.evaluate(
    () => getComputedStyle(document.querySelector('.lms-fixtures')!).gridTemplateColumns.split(' ').length,
  );
  expect(columns, 'fixtures use the extra width').toBeGreaterThanOrEqual(2);
  await page.locator('.lms-play .lms-pick').first().click();
  await onScreen(page, '.lms-actions .pbf-btn');
  await expect(page.locator('.lms-actions .pbf-btn').last()).toBeEnabled();
  await page.locator('.lms-actions .pbf-btn').last().click();
  await page.locator('.lms-matchview').waitFor();
  await expectWide(page);
  await onScreen(page, '.lms-match .pv');
  await page.getByRole('button', { name: 'Skip to result' }).click();
  await expect(page.locator('.verdict')).toBeVisible({ timeout: 20_000 });
  await onScreen(page, '.pbf-play-controls .pbf-btn'); // next round / cash out / new game
  await context.close();
});

test('dialogs fit the frame and keep a readable width on desktop', async ({ browser }) => {
  const { context, page } = await desktop(browser, DESKTOP[3]);
  for (const id of ['accacrash', 'higherlower'] as const) {
    await openGame(page, id);
    const button = page.locator('[role=dialog] .pbf-btn').first();
    await expect(button).toBeVisible();
    await onScreen(page, '[role=dialog] .pbf-btn');
    // measured once the dialog's entrance animation (a scale-in) has settled
    await expect
      .poll(async () => (await button.boundingBox())!.width, { message: `${id}: dialog button keeps a readable width` })
      .toBeLessThanOrEqual(520);
  }
  await dismissIntro(page); // Higher or Lower: through the tutorial steps, each fits as well
  await expect(page.locator('[role=dialog]')).toHaveCount(0);
  await context.close();
});

test('keyboard: the primary action of each game can be reached with Tab and used', async ({ browser }) => {
  const { context, page } = await desktop(browser, DESKTOP[1]);
  const tabTo = async (matches: string) => {
    for (let i = 0; i < 60; i++) {
      await page.keyboard.press('Tab');
      if (await page.evaluate((s) => !!document.activeElement?.matches(s), matches)) return;
    }
    throw new Error(`Tab never reached ${matches}`);
  };

  await openGame(page, 'higherlower');
  await dismissIntro(page);
  await tabTo('.hol-markets button:not([disabled])');
  await page.keyboard.press('Enter');
  await expect(page.locator('.hol-markets button[aria-pressed="true"]')).toHaveCount(1);

  await openGame(page, 'accacrash');
  await dismissIntro(page);
  await page.locator('.acca-panel .pbf-btn', { hasText: /^Bet/ }).first().waitFor({ timeout: 30_000 });
  await tabTo('.acca-panel .acca-action .pbf-btn');
  await page.keyboard.press('Enter');
  await expect(page.locator('.acca-panel .pbf-btn', { hasText: /^Cancel|^Cash out/ }).first()).toBeVisible({
    timeout: 10_000,
  });

  await openGame(page, 'lastmanstanding');
  await dismissIntro(page);
  await tabTo('button.pbf-btn:not([disabled])'); // Start for ...
  await page.keyboard.press('Enter');
  await page.locator('.lms-play').waitFor();
  await tabTo('.lms-play .lms-pick');
  await page.keyboard.press('Enter');
  await expect(page.locator('.lms-actions .pbf-btn').last()).toBeEnabled();
  await context.close();
});

test('resizing between the wide and the compact layout keeps the round and the choices', async ({ browser }) => {
  const { context, page } = await desktop(browser, DESKTOP[1]);

  await openGame(page, 'accacrash');
  await dismissIntro(page);
  const panelA = page.locator('.acca-panel').nth(0);
  await panelA.locator('.pbf-btn', { hasText: /^Bet/ }).waitFor({ timeout: 30_000 });
  await panelA.getByRole('button', { name: 'Raise stake' }).click();
  await panelA.locator('.acca-switch').click();
  await panelA.locator('.pbf-btn', { hasText: /^Bet/ }).click();
  await page.setViewportSize(PHONE);
  await expectCompact(page);
  await expect(panelA.locator('.acca-panel-head span, .acca-stepper b').first()).toContainText('£2.00');
  await expect(panelA.locator('.acca-switch input')).toBeChecked();
  await expect(
    panelA.locator('.pbf-btn', { hasText: /^Cancel|^Cash out/ }).or(panelA.locator('.acca-result')),
  ).toBeVisible();
  await page.setViewportSize(DESKTOP[1]);
  await expectWide(page);
  await expect(panelA.locator('.acca-stepper b')).toHaveText('£2.00');

  await page.setViewportSize(DESKTOP[1]);
  await openGame(page, 'higherlower');
  await dismissIntro(page);
  const down = page.locator('.hol-markets button.down:not([disabled])').first();
  await down.click();
  await page.setViewportSize(PHONE);
  await expectCompact(page);
  await expect(down).toHaveAttribute('aria-pressed', 'true');
  await page.setViewportSize(DESKTOP[1]);
  await expect(down).toHaveAttribute('aria-pressed', 'true');

  await openGame(page, 'lastmanstanding');
  await dismissIntro(page);
  await page.locator('button', { hasText: /^Start for/ }).click();
  await page.locator('.lms-play .lms-pick').first().click();
  const pickText = await page.locator('.lms-lockbar p').textContent();
  await page.setViewportSize(PHONE);
  await expectCompact(page);
  await expect(page.locator('.lms-lockbar p')).toHaveText(pickText!);
  await page.setViewportSize(DESKTOP[1]);
  await expectWide(page);
  await expect(page.locator('.lms-actions .pbf-btn').last()).toBeEnabled();
  await context.close();
});

test('a narrow operator iframe in a desktop browser keeps the compact layout', async ({ browser, baseURL }) => {
  const { context, page } = await desktop(browser, DESKTOP[2]);
  for (const game of GAMES) {
    await page.setContent(
      `<iframe src="${baseURL}/${game.id}/" style="width:360px;height:640px;border:0" title="game"></iframe>`,
    );
    const frame = page.frameLocator('iframe');
    await frame.locator('.pbf-layout').waitFor();
    const s = await page
      .frames()
      .find((f) => f !== page.mainFrame())!
      .evaluate(() => {
        const r = (sel: string) => document.querySelector(sel)!.getBoundingClientRect();
        return { frame: r('.app-frame').width, stage: r('.pbf-play-stage'), controls: r('.pbf-play-controls') };
      });
    expect(s.frame, `${game.id}: the frame follows the iframe`).toBeLessThanOrEqual(360);
    expect(s.controls.top, `${game.id}: compact, controls under the stage`).toBeGreaterThanOrEqual(s.stage.bottom - 1);
  }
  await context.close();
});

test('a host can still cap the desktop width with --pbf-desktop-max', async ({ browser }) => {
  const size = DESKTOP[4]; // 2560 x 1440
  const { context, page } = await desktop(browser, size);
  await openGame(page, 'accacrash');
  // as an operator page would set it, on the root element
  await page.evaluate(() => document.documentElement.style.setProperty('--pbf-desktop-max', '1600px'));
  await expect.poll(async () => (await slots(page)).frame.width).toBeCloseTo(1600, 0);
  const s = await slots(page);
  expect(s.frame.width, 'capped at the host maximum').toBeCloseTo(1600, 0);
  expect(s.frame.left, 'and centred').toBeCloseTo((size.width - 1600) / 2, 0);
  expect(s.controls.left, 'still the wide layout').toBeGreaterThanOrEqual(s.stage.right);
  expect(s.overflowX).toBe(false);
  await context.close();
});
