import { expect, test } from '@playwright/test';
import { networks } from '../src/data/thesis';
import { pages, thesisShown } from './site';

const cut = (threads: readonly (readonly number[])[], sides: readonly number[]) => threads.filter(([a, b]) => sides[a] !== sides[b]).length;

test('the best cuts of the puzzle are the best there are', () => {
  for (const { pins, threads, best, answer } of networks) {
    const all = Array.from({ length: 2 ** pins.length }, (_, n) => cut(threads, pins.map((_, i) => (n >> i) & 1)));
    expect(Math.max(...all)).toBe(best);
    expect(cut(threads, answer)).toBe(best);
  }
});

test('nothing on the site mentions the thesis before it is shown', async ({ page }) => {
  test.skip(thesisShown, 'This build shows it');
  for (const path of pages) {
    await page.goto(path);
    expect(await page.content(), path).not.toMatch(/thesis/i);
  }
  expect((await page.request.get('/thesis/')).status()).toBe(404);
});

test('visitors can cut the network and read the results', async ({ page }) => {
  test.skip(!thesisShown, 'This build has no thesis page');
  await page.goto('/thesis/');
  await expect(page.getByText('0 of 10 threads cut')).toBeVisible();
  const pin = page.getByRole('button', { name: 'Pin 1' });
  await pin.click();
  await expect(pin).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('0 of 10 threads cut')).toBeHidden();
  for (const { pins, threads, best } of networks) {
    await page.getByRole('button', { name: `${pins.length} pins` }).click();
    await page.getByRole('button', { name: 'Show a best cut' }).click();
    await expect(page.getByText(`${best} of ${threads.length} threads cut. That is the best cut there is.`)).toBeVisible();
  }

  const slider = page.getByRole('slider');
  await slider.press('Home');
  await expect(page.getByText('At 0% errors, 3 layers do best')).toBeVisible();
  await slider.press('End');
  await expect(page.getByText('At 10% errors, 1 layer does best')).toBeVisible();
});
