import { expect, signIn, STORE, test } from './fixtures';

const firstPage = (page: import('@playwright/test').Page) => page.getByRole('tab', { name: /^부족/ });

test('로그인하면 첫 화면이 나오고, 새로고침해도 로그인되어 있다', async ({ page }) => {
  await signIn(page);
  await expect(firstPage(page)).toBeVisible();
  await page.reload();
  await expect(firstPage(page)).toBeVisible();
  await expect(page.getByRole('button', { name: '로그인' })).toHaveCount(0);
});

test('틀린 비밀번호의 빨간 글이 보이고, 5번 틀리면 잠겼다고 나온다', async ({ page }) => {
  await signIn(page, 'wrong-one');
  await expect(page.getByRole('alert')).toHaveText('이메일이나 비밀번호가 달라요. 4번 더 틀리면 10분 동안 잠겨요.');
  for (let left = 3; left > 0; left--) {
    await page.getByRole('button', { name: '로그인' }).click();
    await expect(page.getByRole('alert')).toContainText(`${left}번 더 틀리면`);
  }
  await page.getByRole('button', { name: '로그인' }).click();
  await expect(page.getByRole('alert')).toHaveText('5번 틀려서 잠겼어요. 10분 뒤에 다시 해 주세요.');
});

test('빈 칸으로 로그인하면 무엇을 적을지 알려준다', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '로그인' }).click();
  await expect(page.getByRole('alert')).toHaveText('이메일과 비밀번호를 적어 주세요.');
});

test('비밀번호 보기를 누르면 글자가 보인다', async ({ page }) => {
  await page.goto('/');
  const box = page.getByLabel('비밀번호', { exact: true });
  await box.fill('mart');
  await expect(box).toHaveAttribute('type', 'password');
  await page.getByRole('button', { name: '비밀번호 보기' }).click();
  await expect(box).not.toHaveAttribute('type', 'password');
});

test('비밀번호를 잊었으면 이메일로 링크를 보낸다', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '비밀번호를 잊었어요' }).click();
  await expect(page.getByRole('dialog')).toContainText('먼저 이메일 칸에 매장 이메일을 적어 주세요.');
  await page.getByRole('button', { name: '이메일 적기' }).click();
  await page.getByLabel('이메일').fill(STORE.email);
  await page.getByRole('button', { name: '비밀번호를 잊었어요' }).click();
  const sheet = page.getByRole('dialog', { name: '비밀번호를 새로 만들까요?' });
  await expect(sheet).toContainText(STORE.email);
  await sheet.getByRole('button', { name: '링크 보내기' }).click();
  await expect(page.getByRole('status')).toContainText('이메일로 링크를 보냈어요');
});

test('메뉴는 오른쪽에서 열리고 다 만든 화면만 보인다', async ({ shop }) => {
  await shop.getByRole('button', { name: '메뉴 열기' }).click();
  const links = shop.getByRole('navigation', { name: '메뉴' }).getByRole('link');
  await expect(links).toHaveText(['대시보드', '재고', '스캔', '발주서', '입고', '거래처', '설정']);
  const box = (await links.first().boundingBox())!;
  expect(box.x).toBeGreaterThan(100);
  await links.nth(6).click();
  await expect(shop.getByRole('heading', { name: '설정' })).toBeVisible();
});

test('로그인이 풀린 주소를 바로 열면 로그인 화면이 나온다', async ({ page }) => {
  await page.goto('/settings');
  await expect(page.getByRole('button', { name: '로그인' })).toBeVisible();
});
