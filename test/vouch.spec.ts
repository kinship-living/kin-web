// The vouch form in a browser against a stand-in for the API (stub.mjs): the member's link, up to five reasons,
// a name or alias with a city and state, the phrases those reasons become, consent, the submission, the withdrawal
// link, and every state a link can be in. No address or code anywhere. Each screen is checked against WCAG 2.2 AA
// with axe.
import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { received, token as link } from './links.ts';

const VOUCH = 'http://127.0.0.1:54530/friend-vouch';

const heading = (page: Page) => page.locator('section:not([hidden]) h1');

async function accessible(page: Page, screen: string): Promise<void> {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`), screen).toEqual([]);
}

const SNACKS = ['Always brings snacks', 'Will tell me if I look fat in those jeans', 'Checks in on me'];

async function choose(page: Page, labels = SNACKS): Promise<void> {
  for (const label of labels) await page.getByLabel(label, { exact: true }).check();
  await page.getByRole('button', { name: 'THAT’S MY FRIEND' }).click();
  await expect(heading(page)).toHaveText('That sounds like your friend.');
}

async function details(page: Page, who = { name: 'Victoria', city: 'Seattle', state: 'wa' }): Promise<void> {
  await page.getByLabel('What should we call you?').fill(who.name);
  await page.getByLabel('Your city').fill(who.city);
  await page.getByLabel('State (two letters)').fill(who.state);
  await page.getByLabel(/I’m happy for my friend to share/).check();
}

test('a friend chooses reasons, sends them, and takes the vouch back', async ({ page }) => {
  const token = link();
  await page.goto(`${VOUCH}/#${token}`);
  await expect(heading(page)).toHaveText('Why are you friends?');
  await expect(page.locator('body')).not.toContainText('AliceInSeattle');
  await expect(page.locator('#options input')).toHaveCount(9);
  await accessible(page, 'choose');

  await choose(page);
  await expect(page.locator('#phrases li')).toHaveText(
    ['Comes with snacks.', 'Will tell me if I look fat in those jeans.', 'Checks in without being asked.']);
  await accessible(page, 'details');
  await details(page);
  await page.getByRole('button', { name: 'SEND TO MY FRIEND' }).click();
  await expect(heading(page)).toHaveText('You did your friend a solid.');
  await expect(page.getByRole('link', { name: 'TAKE A LOOK AT HUXLEY' })).toHaveAttribute('href', 'https://thehuxley.app/');
  await accessible(page, 'done');
  const [vouch] = await received(token);
  expect(vouch!.args).toMatchObject({ p_options: ['FV005', 'FV031', 'FV018'], p_author_name: 'Victoria', p_city: 'Seattle',
    p_state: 'WA', p_consent: true });

  const withdraw = await page.locator('#withdraw-link').getAttribute('href');
  expect(withdraw).toMatch(new RegExp(`^${VOUCH}/withdraw/#[A-Za-z0-9_-]{43}$`));
  await page.goto(withdraw!);
  await expect(heading(page)).toHaveText('Take your vouch back');
  await accessible(page, 'withdraw');
  await page.getByRole('button', { name: 'Take my vouch back' }).click();
  await expect(heading(page)).toHaveText('Your vouch is withdrawn');
  expect((await received(token))[0]!.withdrawn).toBe(true);
});

// The server answers an expired link as it does a used one.
test('a used or wrong link says so', async ({ page }) => {
  const used = link();
  await page.goto(`${VOUCH}/#${used}`);
  await choose(page);
  await details(page);
  await page.getByRole('button', { name: 'SEND TO MY FRIEND' }).click();
  await expect(heading(page)).toHaveText('You did your friend a solid.');
  // A new page each time: going from one fragment to another on the same page would not load it again.
  for (const hash of ['#nope', `#${randomBytes(24).toString('base64url')}`, `#${used}`]) {
    await page.goto('about:blank');
    await page.goto(`${VOUCH}/${hash}`);
    await expect(heading(page), hash).toHaveText("This link doesn't work any more");
  }
  await accessible(page, 'link');
  await page.goto(`${VOUCH}/withdraw/#nope`);
  await expect(heading(page)).toHaveText("This link doesn't work");
  await page.goto('about:blank');
  await page.goto(`${VOUCH}/withdraw/#${randomBytes(24).toString('base64url')}`);
  await page.getByRole('button', { name: 'Take my vouch back' }).click();
  await expect(heading(page)).toHaveText("This link doesn't work");
});

test('five reasons at most, kept going back, and the details and consent checked before anything is sent', async ({ page }) => {
  const token = link();
  await page.goto(`${VOUCH}/#${token}`);
  await page.getByRole('button', { name: 'THAT’S MY FRIEND' }).click();
  await expect(page.locator('#choose-error')).toHaveText('Choose at least one.');

  const five = ['Funny', 'Smart', 'Thoughtful', 'Kind', 'Honest'];
  for (const label of five) await page.getByLabel(label, { exact: true }).check();
  await expect(page.locator('#count')).toHaveText('5 of 5 selected');
  await expect(page.locator('#selection-note')).toHaveText('Five picked. Uncheck one to choose something else.');
  await expect(page.getByLabel('Loyal', { exact: true })).toBeDisabled();
  await accessible(page, 'five chosen');
  await page.getByLabel('Kind', { exact: true }).uncheck();
  await page.getByLabel('Loyal', { exact: true }).check();
  await choose(page, []);
  await expect(page.locator('#phrases li')).toHaveText(['Dangerously funny.', 'Good company for your brain.',
    'Thinks of the little things.', 'Tells me the truth, even when I’d prefer fiction.', 'Still in my corner when it’s inconvenient.']);
  await page.getByRole('button', { name: 'Back to my choices' }).click();
  await expect(page.locator('#options input:checked')).toHaveCount(5);
  await page.getByRole('button', { name: 'THAT’S MY FRIEND' }).click();

  await page.getByRole('button', { name: 'SEND TO MY FRIEND' }).click();
  for (const id of ['name', 'city', 'state']) {
    await expect(page.locator(`#${id}-error`)).toBeVisible();
    await expect(page.locator(`#${id}`)).toHaveAttribute('aria-invalid', 'true');
  }
  await expect(page.locator('#name')).toBeFocused();
  await accessible(page, 'empty details');
  await page.getByLabel('What should we call you?').fill('Sam');
  await page.getByLabel('Your city').fill('Tacoma');
  await page.getByLabel('State (two letters)').fill('W1');
  await page.getByRole('button', { name: 'SEND TO MY FRIEND' }).click();
  await expect(page.locator('#state-error')).toHaveText('Use a two-letter state abbreviation, like WA.');
  await page.getByLabel('State (two letters)').fill('WA');
  await page.getByRole('button', { name: 'SEND TO MY FRIEND' }).click();
  await expect(page.locator('#consent-error')).toHaveText('Confirm you’re happy for these to be shared.');
  await expect(page.getByLabel(/I’m happy for my friend to share/)).toBeFocused();
  await accessible(page, 'no consent');
  expect(await received(token)).toEqual([]);
});

test('an answer lost on its way back is retried without sending twice', async ({ page }) => {
  const token = link();
  let first = true;
  await page.route('**/rest/v1/rpc/submit_vouch', async (route) => {
    if (!first) return route.continue();
    first = false;
    await route.fetch(); // the server receives it and accepts the vouch
    return route.abort('connectionreset'); // and the answer never arrives
  });
  await page.goto(`${VOUCH}/#${token}`);
  await choose(page);
  await details(page);
  await page.getByRole('button', { name: 'SEND TO MY FRIEND' }).click();
  await expect(page.locator('#submit-error')).toHaveText("We couldn't reach HUXLEY. Check your connection and try again.");
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(heading(page)).toHaveText('You did your friend a solid.');
  expect(await received(token)).toHaveLength(1);
});

test('a reload after a lost answer finds the vouch it sent and its withdrawal link', async ({ page }) => {
  const token = link();
  let first = true;
  await page.route('**/rest/v1/rpc/submit_vouch', async (route) => {
    if (!first) return route.continue();
    first = false;
    await route.fetch();
    return route.abort('connectionreset');
  });
  await page.goto(`${VOUCH}/#${token}`);
  await choose(page);
  await details(page);
  await page.getByRole('button', { name: 'SEND TO MY FRIEND' }).click();
  await expect(page.locator('#submit-error')).toBeVisible();
  await page.reload();
  await expect(heading(page)).toHaveText('You did your friend a solid.');
  expect(await received(token)).toHaveLength(1);
  const withdraw = await page.locator('#withdraw-link').getAttribute('href');
  await page.goto(withdraw!);
  await page.getByRole('button', { name: 'Take my vouch back' }).click();
  await expect(heading(page)).toHaveText('Your vouch is withdrawn');
});

test('the folder on the WordPress host: its own pages only, and nothing for the WordPress pages to read', async ({ page }) => {
  const token = link();
  // The address alone says what the page is for.
  await page.goto(`${VOUCH}/`);
  await expect(heading(page)).toHaveText('Vouch for a friend');
  await accessible(page, 'about');

  await page.goto('about:blank'); // from one fragment to another would not load the page again
  await page.goto(`${VOUCH}/#${token}`);
  await expect(heading(page)).toHaveText('Why are you friends?');
  await page.getByLabel('Funny', { exact: true }).check();
  // The tab's sessionStorage is the origin's, WordPress pages included: the draft is there, the token is not.
  const stored = await page.evaluate(() => Object.keys(sessionStorage).map((k) => [k, sessionStorage.getItem(k)!]));
  expect(stored.map(([k]) => k)).toEqual([expect.stringMatching(/^kin-vouch-draft:[A-Za-z0-9_-]{43}$/)]);
  expect(stored.flat().join(' ')).not.toContain(token);
  for (const footer of await page.locator('footer a').all()) {
    await expect(footer).toHaveAttribute('target', '_blank');
    await expect(footer).toHaveAttribute('rel', 'noopener');
  }
});
