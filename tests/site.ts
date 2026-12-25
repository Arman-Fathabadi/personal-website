import { existsSync } from 'node:fs';
import { expect, type Page } from '@playwright/test';
import { projects } from '../src/data/projects';

/** Only the test address shows the thesis page for now, see next.config. */
export const thesisShown = existsSync('dist/thesis/index.html');

export const pages = ['/', '/at-a-glance/', ...(thesisShown ? ['/thesis/'] : []), ...projects.map((p) => `/projects/${p.slug}/`), '/system/'];

/** Collects everything the browser complains about: script errors, missing files, blocked scripts. */
export function complaints(page: Page) {
  const list: string[] = [];
  page.on('pageerror', (e) => list.push(e.message));
  page.on('console', (m) => m.type() === 'error' && list.push(m.text()));
  page.on('response', (r) => r.status() >= 400 && list.push(`${r.status()} ${r.url()}`));
  return list;
}

/** Opens a page with the film in its lightest version and waits until the 3D runs. */
export async function openFilm(page: Page, path = '/') {
  await page.goto(`${path}?webgl&quality=low`);
  await expect(page.locator('[class*=Film_ready]')).toBeAttached({ timeout: 60_000 });
}
