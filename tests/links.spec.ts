import { expect, test } from '@playwright/test';
import { projects } from '../src/data/projects';
import { site } from '../src/data/site';
import { complaints, pages } from './site';

test('every link and file on every page exists', async ({ page, request }) => {
  const seen = new Set<string>();
  for (const path of pages) {
    await page.goto(path);
    const found = await page.evaluate(() => [
      ...[...document.links].map((a) => a.href),
      ...[...document.querySelectorAll<HTMLImageElement>('img')].map((i) => i.src),
      ...[...document.querySelectorAll('video')].flatMap((v) => [v.src, v.poster]),
      ...[...document.querySelectorAll('source')].map((s) => new URL(s.srcset, location.href).href),
      ...[...document.querySelectorAll<HTMLLinkElement>('link[href]')].map((l) => l.href),
    ]);
    const ids = await page.evaluate(() => [...document.querySelectorAll('[id]')].map((e) => e.id));
    for (const href of found) {
      const url = new URL(href);
      if (url.protocol === 'mailto:') {
        expect(url.pathname).toBe(site.email);
        continue;
      }
      expect(url.protocol, href).toMatch(/^https?:$/);
      if (url.origin !== new URL(page.url()).origin) {
        expect(url.protocol, href).toBe('https:');
        continue;
      }
      if (url.pathname === path && url.hash) expect(ids, href).toContain(url.hash.slice(1));
      seen.add(url.pathname);
    }
  }
  for (const path of seen) expect((await request.get(path)).status(), path).toBe(200);
});

test('unknown addresses get the not-found page', async ({ page }) => {
  const answer = await page.goto('/no-such-page/');
  expect(answer!.status()).toBe(404);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('This road ends here');
  await expect(page.getByRole('link', { name: 'Go to the start' })).toBeVisible();
});

for (const path of pages) {
  test(`${path} opens without complaints from the browser`, async ({ page }) => {
    const list = complaints(page);
    await page.goto(path, { waitUntil: 'networkidle' });
    expect(await page.title()).toContain('Arman Fathabadi');
    expect(await page.locator('meta[name=description]').getAttribute('content')).toBeTruthy();
    expect(list).toEqual([]);
  });
}

test('without JavaScript every project, the letter and the email address can be read', async ({ browser }) => {
  const page = await (await browser.newContext({ javaScriptEnabled: false })).newPage();
  await page.goto('/');
  for (const { name } of projects) await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Write to me' })).toBeVisible();
  await expect(page.getByRole('link', { name: site.email })).toBeVisible();
});

test('search engines find every page and who it is about', async ({ page, request }) => {
  expect(await (await request.get('/robots.txt')).text()).toContain(`${site.url}/sitemap.xml`);
  const map = await (await request.get('/sitemap.xml')).text();
  for (const path of pages) {
    await page.goto(path);
    if (await page.locator('meta[name=robots][content*=noindex]').count()) {
      expect(map).not.toContain(path);
      continue;
    }
    expect(map).toContain(`<loc>${site.url}${path}</loc>`);
    await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', site.url + path);
    const person = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent())!);
    expect(person).toMatchObject({ '@type': 'Person', name: 'Arman Fathabadi', sameAs: [site.github, site.linkedin] });
  }
});
