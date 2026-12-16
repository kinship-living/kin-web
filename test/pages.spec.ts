// The development builds as GitHub Pages serves them: under /kin-web/, with no headers,
// so the only policy is the one each page carries. A whole vouch and its withdrawal work there, the withdrawal
// link stays under the base path, and a page cannot reach anything but the API.
import { expect, test } from '@playwright/test';
import { token as link } from './links.ts';

const SITE = 'http://127.0.0.1:54532/kin-web';

test('a vouch and its withdrawal under the GitHub Pages base path', async ({ page }) => {
  const token = link();
  const response = await page.goto(`${SITE}/vouch/#${token}`);
  expect(response?.headers()['content-security-policy']).toBeUndefined();
  await expect(page.locator('meta[http-equiv="Content-Security-Policy"]')).toHaveAttribute('content', /connect-src http:\/\/127\.0\.0\.1:54540;/);
  await expect(page.locator('section:not([hidden]) h1')).toHaveText('Why are you friends?');

  // The in-page policy is the one in force: the browser itself blocks a request anywhere but the API.
  const violated = await page.evaluate(() => new Promise<string>((resolve) => {
    document.addEventListener('securitypolicyviolation', (e) => resolve(e.effectiveDirective), { once: true });
    fetch('https://example.com/').catch(() => undefined);
  }));
  expect(violated).toBe('connect-src');

  await page.getByLabel('Always brings snacks', { exact: true }).check();
  await page.getByRole('button', { name: 'THAT’S MY FRIEND' }).click();
  await page.getByLabel('What should we call you?').fill('Rosa');
  await page.getByLabel('Your city').fill('Tacoma');
  await page.getByLabel('State (two letters)').fill('WA');
  await page.getByLabel(/I’m happy for my friend to share/).check();
  await page.getByRole('button', { name: 'SEND TO MY FRIEND' }).click();
  await expect(page.locator('section:not([hidden]) h1')).toHaveText('You did your friend a solid.');

  const withdraw = await page.locator('#withdraw-link').getAttribute('href');
  expect(withdraw).toMatch(new RegExp(`^${SITE}/vouch/withdraw/#[A-Za-z0-9_-]{43}$`));
  await page.goto(withdraw!);
  await page.getByRole('button', { name: 'Take my vouch back' }).click();
  await expect(page.locator('section:not([hidden]) h1')).toHaveText('Your vouch is withdrawn');
});

test('older development builds link to vouch/v, which opens the form too', async ({ page }) => {
  const token = link();
  await page.goto(`${SITE}/vouch/v#${token}`);
  await expect(page.locator('section:not([hidden]) h1')).toHaveText('Why are you friends?');
});

test('the index links the vouch form', async ({ page }) => {
  await page.goto(`${SITE}/`);
  await page.getByRole('link', { name: 'The vouch form' }).click();
  await expect(page).toHaveURL(`${SITE}/vouch/`);
  await expect(page.locator('section:not([hidden]) h1')).toHaveText('Vouch for a friend');
});
