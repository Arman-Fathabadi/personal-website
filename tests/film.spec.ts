import { expect, test } from '@playwright/test';
import { complaints, openFilm } from './site';

test('the film starts, follows the page to the last scene and stays free of errors', async ({ page }) => {
  const list = complaints(page);
  await page.setViewportSize({ width: 640, height: 400 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openFilm(page);
  for (const stop of [1, 2, 3, 4, 5, 7]) {
    await page.locator(`[data-stop="${stop}"]`).evaluate((s: HTMLElement) => window.scrollTo(0, s.offsetTop));
    await expect(page.locator(`[data-scene="${stop}"]`)).toBeAttached();
    await expect(page.locator('[data-late]')).toHaveCount(0, { timeout: 40_000 });
  }
  expect(list).toEqual([]);
});

test('the film comes back after the browser took its graphics away, and gives up after a few times', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 400 });
  await page.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...a: Parameters<typeof real>) {
      const context = real.apply(this, a);
      if (a[0] === 'webgl2' && this.isConnected) (window as unknown as { gl: unknown }).gl = context;
      return context;
    } as typeof real;
  });
  await openFilm(page);
  const lose = () => page.evaluate(() => (window as unknown as { gl: WebGL2RenderingContext }).gl.getExtension('WEBGL_lose_context')!.loseContext());
  const ready = page.locator('[class*=Film_ready]');
  const picture = page.locator('[data-stop="0"] picture img');
  for (let i = 0; i < 2; i++) {
    await lose();
    await expect(picture).toBeVisible();
    await expect(ready).toBeAttached({ timeout: 40_000 });
    await expect(picture).toBeHidden();
  }
  await lose();
  await expect(page.locator('[class*=Film_flat]')).toBeAttached();
  await expect(picture).toBeVisible();
  await expect(page.getByRole('button', { name: 'Pause motion' })).toHaveCount(0);
});

test('visitors can draw a function and plan three weeks', async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 700 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openFilm(page, '/projects/scientific-calculator/');
  const box = page.getByLabel('Your function of x and y');
  await box.fill('sin(x) *');
  await box.press('Enter');
  await expect(box).toHaveAttribute('aria-invalid', 'true');
  await box.fill('sin(x) * y');
  await box.press('Enter');
  await expect(box).toHaveAttribute('aria-invalid', 'false');
  await openFilm(page, '/projects/preptime/');
  await page.getByRole('button', { name: 'Plan three weeks' }).click();
  await expect(page.getByText(/tasks planned/)).toBeVisible();
});
