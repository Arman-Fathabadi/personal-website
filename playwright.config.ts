import { defineConfig } from '@playwright/test';

const browser = (process.env.BROWSER ?? 'chromium') as 'chromium' | 'firefox' | 'webkit';
const chrome = {
  // The test computers at GitHub come with Chrome.
  channel: process.env.CI ? 'chrome' : undefined,
  launchOptions: { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
};

/** The tests look at the finished site in `dist`, so run `npm run build` first. */
export default defineConfig({
  testDir: 'tests',
  outputDir: 'test-results',
  fullyParallel: true,
  // The 3D is drawn without a graphics chip here, so it takes its time, and more pages at once would only wait for each other.
  workers: process.env.CI ? 2 : 3,
  timeout: 150_000,
  expect: { timeout: 30_000 },
  forbidOnly: Boolean(process.env.CI),
  // The Macs at GitHub share their graphics chip and lose it now and then.
  retries: process.env.CI ? (browser === 'webkit' ? 2 : 1) : 0,
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  use: {
    baseURL: 'http://localhost:4180',
    browserName: browser,
    ...(browser === 'chromium' && chrome),
  },
  webServer: { command: 'npm run serve', url: 'http://localhost:4180', reuseExistingServer: !process.env.CI },
});
