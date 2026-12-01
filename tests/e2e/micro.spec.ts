// Micro frame (200 x 200 CSS px, an explicit acceptance size): every game keeps its stage visible and every
// essential control on screen, inside its own panel, and big enough to tap.
import { test } from '@playwright/test';

import { dismissIntro, expect, GAMES, openGame, type GameId } from './helpers';

const SIZES = [
  { width: 200, height: 200 },
  { width: 283, height: 192 }, // wide and short: must not switch to the side-by-side layout
];
const MIN_STAGE_HEIGHT = 40;
const MIN_TAP_HEIGHT = 28;

/** Acca Crash: opens both settings views and turns Auto on, the tallest state of the bet panels. */
async function prepare(page: import('@playwright/test').Page, id: GameId) {
  if (id !== 'accacrash') return;
  await page.locator('.acca-panel .pbf-btn', { hasText: /^Bet/ }).first().waitFor({ timeout: 30_000 });
  for (const label of ['A', 'B']) {
    await page.getByRole('button', { name: `Bet settings ${label}` }).click();
  }
  for (const sw of await page.locator('.acca-switch').all()) {
    if (!(await sw.locator('input').isChecked())) await sw.click();
  }
}

for (const game of GAMES) {
  for (const size of SIZES) {
    test(`${game.id} fits ${size.width}x${size.height}`, async ({ browser }) => {
      const context = await browser.newContext({
        viewport: { width: size.width, height: size.height },
        hasTouch: true,
      });
      const page = await context.newPage();
      await openGame(page, game.id);
      await dismissIntro(page);
      if (game.id === 'lastmanstanding') {
        await page.locator('button', { hasText: /^Start for/ }).click();
        await page.locator('.lms-play').waitFor();
      }
      await prepare(page, game.id);

      const m = await page.evaluate(() => {
        const box = (e: Element) => e.getBoundingClientRect();
        const stage = document.querySelector('.pbf-play-stage') as HTMLElement;
        const controls = document.querySelector('.pbf-play-controls') as HTMLElement;
        const head = document.querySelector('.pbf-play-head') as HTMLElement | null;
        const visible = (e: Element) => !!(e as HTMLElement).offsetParent && box(e).width > 0;
        const buttons = [...controls.querySelectorAll('button, select')].filter(visible);
        const parentOverflow: string[] = [];
        for (const root of [controls, head].filter(Boolean) as HTMLElement[]) {
          for (const e of root.querySelectorAll('*')) {
            if (!visible(e) || e.closest('.pbf-play-stage')) continue;
            const r = box(e);
            const p = box(e.parentElement!);
            if (r.left < p.left - 1 || r.right > p.right + 1) {
              parentOverflow.push(
                `${(e as HTMLElement).className || e.tagName} in ${(e.parentElement as HTMLElement).className}`,
              );
            }
          }
        }
        return {
          stageHeight: box(stage).height,
          controlsBottom: Math.max(...buttons.map((b) => box(b).bottom)),
          controlsRight: Math.max(...buttons.map((b) => box(b).right)),
          controlsLeft: Math.min(...buttons.map((b) => box(b).left)),
          smallest: Math.min(...buttons.filter((b) => b.tagName === 'BUTTON').map((b) => box(b).height)),
          count: buttons.length,
          headRight: head ? box(head).right : 0,
          parentOverflow,
          overflowX: (document.querySelector('.pbf-layout') as HTMLElement).scrollWidth > innerWidth,
        };
      });

      expect(m.count, 'essential controls found').toBeGreaterThan(0);
      expect(m.stageHeight, 'stage stays visible').toBeGreaterThanOrEqual(MIN_STAGE_HEIGHT);
      expect(m.controlsBottom, 'controls end inside the frame').toBeLessThanOrEqual(size.height);
      expect(m.controlsRight, 'no control clipped on the right').toBeLessThanOrEqual(size.width + 1);
      expect(m.controlsLeft).toBeGreaterThanOrEqual(-1);
      expect(m.smallest, 'buttons stay tappable').toBeGreaterThanOrEqual(MIN_TAP_HEIGHT);
      expect(m.headRight, 'header stays inside the frame').toBeLessThanOrEqual(size.width);
      expect(m.parentOverflow, 'nothing sticks out of its own panel').toEqual([]);
      expect(m.overflowX, 'no horizontal overflow').toBe(false);
      await context.close();
    });
  }
}
