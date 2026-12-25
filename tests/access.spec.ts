import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { expect, test, type Page } from '@playwright/test';
import { projects } from '../src/data/projects';
import { openFilm, pages } from './site';

const axe = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
type Result = { violations: { id: string; nodes: { target: string[] }[] }[] };

async function faults(page: Page) {
  // The page itself allows no foreign scripts, so this comes in through the browser's own tools.
  await page.evaluate(axe);
  return page.evaluate(async () => {
    const tags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];
    const { violations } = (await (window as unknown as { axe: { run(o: object): Promise<Result> } }).axe.run({ runOnly: tags })) as Result;
    return violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`);
  });
}

for (const [width, height] of [[320, 640], [390, 745], [820, 1106], [844, 390], [1440, 900]]) {
  test(`no accessibility faults and nothing too wide at ${width} by ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    for (const path of [...pages, '/no-such-page/']) {
      await page.goto(path);
      expect(await faults(page), path).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), path).toBeLessThanOrEqual(0);
    }
  });
}

for (const [width, height] of [[390, 745], [1440, 900]]) {
  test(`the Tab key reaches everything on screen at ${width} by ${height}`, async ({ page, browserName }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openFilm(page);
    const focused = () =>
      page.evaluate(() => {
        const e = document.activeElement as HTMLElement | null;
        if (!e || e === document.body) return null;
        const box = e.getBoundingClientRect();
        let shown = 1;
        for (let x: Element | null = e; x; x = x.parentElement) shown *= Number(getComputedStyle(x).opacity);
        return { name: (e.textContent || e.id).trim().slice(0, 30), top: box.top, bottom: box.bottom, screen: innerHeight, scroll: scrollY, shown, seen: box.top > -1 && box.bottom < innerHeight + 1 && shown > 0.9 };
      });
    let stops = 0;
    for (; stops < 80; stops++) {
      // Safari skips links unless the Option key is held.
      await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
      const at = await focused();
      if (!at) break;
      // The page scrolls to the scene of a link that has faded out, and the words come with it.
      let now = at;
      await expect
        .poll(async () => ((now = (await focused()) ?? now), now.seen))
        .toBe(true)
        .catch(() => {
          throw new Error(`${at.name} is not on screen: ${JSON.stringify(now)}`);
        });
    }
    expect(stops).toBeGreaterThan(20);
  });
}

test('on paper the home page is only words, on three sheets at most', async ({ page }) => {
  await page.setViewportSize({ width: 720, height: 960 });
  await openFilm(page);
  await page.emulateMedia({ media: 'print' });
  for (const { name } of projects) await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
  await expect(page.locator('canvas')).toBeHidden();
  expect(await page.evaluate(() => document.body.scrollHeight)).toBeLessThan(3 * 960);
});
