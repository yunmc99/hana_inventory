import { test as base, expect, type Locator, type Page } from '@playwright/test';
import { STORE } from './store';

const CONTROL = `http://127.0.0.1:${process.env.E2E_PORT ?? 4600}`;

type Fixtures = {
  /** alike: also products that wait to be joined and counted. order: also companies with an email, and what they ask. */
  more: 'alike' | 'order' | undefined;
  /** Signs in. The dashboard is the first page. */
  home: Page;
  /** Signs in and opens the shelves. */
  shop: Page;
};

export const test = base.extend<Fixtures>({
  more: [undefined, { option: true }],
  // Every test gets its own server and database.
  baseURL: async ({ more }, use) => {
    const url = await (await fetch(`${CONTROL}/new?more=${more ?? ''}`)).text();
    await use(url);
    await fetch(`${CONTROL}/done?url=${encodeURIComponent(url)}`);
  },
  home: async ({ page }, use) => {
    await signIn(page);
    await expect(page.getByRole('tab', { name: /^부족/ })).toBeVisible();
    await use(page);
  },
  shop: async ({ home }, use) => {
    await openMenu(home, '재고');
    await expect(home.getByRole('heading', { name: /^재고 / })).toBeVisible();
    await use(home);
  },
});

export async function signIn(page: Page, password = STORE.password) {
  await page.goto('/');
  await page.getByLabel('이메일').fill(STORE.email);
  await page.getByLabel('비밀번호', { exact: true }).fill(password);
  await page.getByRole('button', { name: '로그인' }).click();
}

/** The server does what it is asked, but its answer never reaches the phone. Returns how to let answers through again. */
export async function loseAnswers(page: Page, url: string) {
  await page.route(url, async (route) => {
    await route.fetch();
    await route.abort();
  });
  return () => page.unroute(url);
}

/** The emails that went out. */
export const mails = async (baseURL: string | undefined): Promise<{ to: string; subject: string; text: string }[]> => (await fetch(`${CONTROL}/mails?url=${encodeURIComponent(baseURL!)}`)).json();

/** The mail server refuses the next email (fail), or never says whether it took it (doubt). */
export const breakMail = (baseURL: string | undefined, how: 'fail' | 'doubt') => fetch(`${CONTROL}/${how}?url=${encodeURIComponent(baseURL!)}`);

/** Coming back to the app reads everything again. */
export const look = (page: Page) => page.evaluate(() => void window.dispatchEvent(new Event('visibilitychange')));

/** What another phone would do. */
export async function setStock(page: Page, name: string, n: number) {
  const [product] = await found(page, name);
  const body = JSON.stringify({ set: n });
  await page.evaluate(
    ([url, sent]) => fetch(url!, { method: 'POST', body: sent, headers: { authorization: `Bearer ${localStorage.getItem('token')}`, 'content-type': 'application/json', 'x-request-id': crypto.randomUUID() } }),
    [`/api/products/${product!.id}/stock`, body],
  );
}

/** What the server itself has under a name, whatever the screen says. */
export const found = (page: Page, name: string): Promise<{ id: string; stock: number | null }[]> =>
  page.evaluate(async (q) => (await fetch(`/api/search?q=${encodeURIComponent(q)}`, { headers: { authorization: `Bearer ${localStorage.getItem('token')}` } })).json(), name);

/** Being in the page is not enough for a note: nothing may lie on top of it. */
export async function expectReadable(note: Locator) {
  await note.click({ trial: true, timeout: 5000 });
}

export async function openMenu(page: Page, name: string) {
  await page.getByRole('button', { name: '메뉴 열기' }).click();
  await page.getByRole('link', { name, exact: true }).click();
  // It fades out. Opened again too early, there would be two.
  await expect(page.getByRole('navigation', { name: '메뉴' })).toHaveCount(0);
}

/** Opens the settings, and one of its pages by the start of its name. */
export async function openSettings(page: Page, name?: string) {
  await openMenu(page, '설정');
  if (name) await page.getByRole('button', { name: new RegExp(`^${name}`) }).click();
}

export { expect, STORE };
