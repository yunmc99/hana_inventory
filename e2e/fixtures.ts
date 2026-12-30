import { test as base, expect, type Page } from '@playwright/test';
import { STORE } from './store';

const CONTROL = `http://127.0.0.1:${process.env.E2E_PORT ?? 4600}`;

type Fixtures = {
  /** Signs in and opens a page of the app. */
  shop: Page;
};

export const test = base.extend<Fixtures>({
  // Every test gets its own server and database.
  baseURL: async ({}, use) => {
    const url = await (await fetch(`${CONTROL}/new`)).text();
    await use(url);
    await fetch(`${CONTROL}/done?url=${encodeURIComponent(url)}`);
  },
  shop: async ({ page }, use) => {
    await signIn(page);
    await expect(page.getByRole('heading', { name: /^재고 / })).toBeVisible();
    await use(page);
  },
});

export async function signIn(page: Page, password = STORE.password) {
  await page.goto('/');
  await page.getByLabel('이메일').fill(STORE.email);
  await page.getByLabel('비밀번호', { exact: true }).fill(password);
  await page.getByRole('button', { name: '로그인' }).click();
}

export { expect, STORE };
