import { expect, test, type Page } from '@playwright/test';
import { site } from '../src/data/site';

const write = async (page: Page) => {
  await page.getByLabel('Your name').fill('Ada Example');
  await page.getByLabel('Your email').fill('ada@example.com');
  await page.getByLabel('Message').fill('Hello from a test.');
};

test('the contact form says what is missing', async ({ page }) => {
  await page.goto('/system/');
  await page.getByRole('button', { name: site.formKey ? 'Send message' : 'Write this email' }).click();
  await expect(page.getByText('Add your name so I know who is writing.')).toBeVisible();
  await expect(page.getByLabel('Your name')).toBeFocused();
});

test('the contact form sends the message, and keeps it when that fails', async ({ page }) => {
  test.skip(!site.formKey, 'No key yet, so the form opens the email app');
  const sent: unknown[] = [];
  let works = false;
  await page.route('https://api.web3forms.com/submit', (route) => {
    sent.push(route.request().postDataJSON());
    return route.fulfill({ status: works ? 200 : 500, json: { success: works } });
  });
  await page.goto('/system/');
  await write(page);
  const send = page.getByRole('button', { name: 'Send message' });
  await send.click();
  await expect(page.getByText('Your message wasn’t sent')).toBeVisible();
  await expect(page.getByLabel('Message')).toHaveValue('Hello from a test.');
  await expect(page.getByRole('link', { name: 'send it from your email app' })).toHaveAttribute('href', /^mailto:.*Hello%20from%20a%20test/);

  works = true;
  await send.click();
  await expect(page.getByText('Your message is in my inbox.')).toBeInViewport({ ratio: 1 });
  await expect(page.getByLabel('Message')).toHaveValue('');
  expect(sent).toHaveLength(2);
  expect(sent[1]).toEqual({
    access_key: site.formKey,
    subject: 'Portfolio message from Ada Example',
    name: 'Ada Example',
    email: 'ada@example.com',
    message: 'Hello from a test.',
    botcheck: false,
  });
});

test('only visits to the live address are counted, once for each page', async ({ page, baseURL }) => {
  test.skip(!site.counter, 'No counter yet');
  const visits: string[] = [];
  await page.route('https://*.goatcounter.com/**', (route) => {
    visits.push(new URL(route.request().url()).searchParams.get('p') ?? '');
    return route.fulfill({ status: 200, body: '' });
  });
  await page.goto('/at-a-glance/');
  await page.waitForTimeout(1500);
  expect(visits).toEqual([]);

  await page.route(`${site.url}/**`, async (route) => {
    const { pathname, search } = new URL(route.request().url());
    await route.fulfill({ response: await route.fetch({ url: baseURL + pathname + search }) });
  });
  await page.goto(`${site.url}/at-a-glance/`);
  await expect.poll(() => visits).toEqual(['/at-a-glance/']);
  await page.getByRole('link', { name: 'How I built it' }).first().click();
  await expect.poll(() => visits).toEqual(['/at-a-glance/', '/projects/fatal-chase/']);
});
