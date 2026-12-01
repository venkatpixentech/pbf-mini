// Every game: loads from a subfolder, becomes playable with no failed requests or console messages, and a click
// changes the game state (interactive, not just rendered).
import { test } from '@playwright/test';

import { actionButton, dismissIntro, expect, GAMES, openGame, pageText, watch } from './helpers';

for (const game of GAMES) {
  test.describe(game.id, () => {
    test('loads from a subfolder and is playable with a clean console', async ({ page }) => {
      const seen = watch(page);
      await openGame(page, game.id);
      expect(seen.failed, 'failed requests').toEqual([]);
      expect(seen.messages, 'console and page errors').toEqual([]);
      const canvases = await page.locator('canvas').count();
      expect(canvases, 'canvases (Pixi games draw exactly one, DOM games none)').toBe(game.pixi ? 1 : 0);
      const marks = await page.evaluate(() => performance.getEntriesByType('mark').map((m) => m.name));
      expect(marks).toContain('pbf:playable');
      expect(marks.includes('pbf:renderer'), 'Pixi stage created only for Pixi games').toBe(game.pixi);
    });

    // The boot runs a game's renderer hooks (game.startup) and nothing else: Pixi games warm the renderer, preload
    // their critical assets and keep the overlay until the first frame; a DOM game runs none of these steps.
    test('startup runs the renderer hooks of Pixi games only', async ({ page }) => {
      await openGame(page, game.id);
      const at = await page.evaluate(() =>
        Object.fromEntries(performance.getEntriesByType('mark').map((m) => [m.name, m.startTime])),
      );
      const rendererMarks = ['pbf:renderer-warm', 'pbf:critical-assets', 'pbf:renderer', 'pbf:first-render'];
      if (!game.pixi) {
        expect(
          rendererMarks.filter((m) => m in at),
          'renderer marks in a DOM game',
        ).toEqual([]);
        return;
      }
      expect(at['pbf:renderer-warm'], 'renderer warmed during boot').toBeDefined();
      expect(at['pbf:first-render'], 'critical scene drawn').toBeDefined();
      expect(at['pbf:first-render'], 'overlay waits for the first frame').toBeLessThanOrEqual(at['pbf:playable']);
      if (game.id === 'higherlower') {
        // the only game with first-screen assets (Acca Crash draws its curve from code and preloads nothing)
        expect(at['pbf:critical-assets'], 'critical assets preloaded').toBeDefined();
        expect(at['pbf:critical-assets'], 'assets preloaded before the screen mounts').toBeLessThanOrEqual(
          at['pbf:critical'],
        );
      }
    });

    test('a click changes the game state', async ({ page }) => {
      await openGame(page, game.id);
      await dismissIntro(page);
      const before = await pageText(page);
      await actionButton(page, game.id).click();
      await expect.poll(() => pageText(page), { timeout: 5000 }).not.toBe(before);
    });
  });
}
