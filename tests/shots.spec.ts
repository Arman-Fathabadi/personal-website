import { expect, test, type Page } from '@playwright/test';

const paused = (page: Page) => page.locator('video').evaluate((v: HTMLVideoElement) => v.paused);

test('the recording of an app plays while it can be seen and stops when asked', async ({ page }) => {
  await page.goto('/projects/preptime/');
  expect(await paused(page)).toBe(true);
  await page.locator('video').scrollIntoViewIfNeeded();
  const button = page.getByRole('button', { name: 'the recording' });
  await expect(button).toHaveText(/Pause/);
  await button.click();
  await expect(button).toHaveText(/Play/);
  expect(await paused(page)).toBe(true);
});

test('people who asked for less motion start the recording themselves', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/projects/scientific-calculator/');
  const button = page.getByRole('button', { name: 'the recording' });
  await button.scrollIntoViewIfNeeded();
  await page.waitForTimeout(1500);
  await expect(button).toHaveText(/Play/);
  await button.click();
  await expect(button).toHaveText(/Pause/);
});
