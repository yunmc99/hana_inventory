import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

const open = (page: Page, category: string) => page.getByRole('button', { name: new RegExp(`^${category}`) }).click();
const goods = (page: Page) => page.getByTestId('goods');
const sheet = (page: Page) => page.getByRole('dialog');

test('첫 화면은 카테고리마다 가짓수와 부족한 수를 보여준다', async ({ shop }) => {
  await expect(shop.getByRole('heading', { name: '재고 8가지' })).toBeVisible();
  await expect(shop.getByRole('button', { name: /^과자/ })).toContainText('5가지 부족 2');
  await expect(shop.getByRole('button', { name: /^음료/ })).toContainText('1가지');
  await expect(shop.getByRole('button', { name: /^음료/ })).not.toContainText('부족');
});

test('카테고리 → 상품 → 개수 1,240으로 저장 → 목록에 1,240, 토스트의 되돌리기로 원래 숫자', async ({ shop }) => {
  await open(shop, '과자');
  await expect(shop.getByRole('heading', { name: '과자 5가지' })).toBeVisible();
  await shop.getByRole('button', { name: '바삭 새우칩 75g 3개' }).click();
  await expect(sheet(shop)).toContainText('지난번 산 곳');
  await expect(sheet(shop)).toContainText('가나상사');
  await shop.getByLabel('지금 개수').fill('1,240');
  await expect(sheet(shop)).toContainText('62박스, 1박스에 20개');
  await shop.getByRole('button', { name: '개수 저장' }).click();
  await expect(sheet(shop)).toHaveCount(0);
  await expect(shop.getByRole('button', { name: '바삭 새우칩 75g 1,240개' })).toBeVisible();
  await expect(shop.getByRole('status')).toContainText('바삭 새우칩 1,240개로 고침');
  await shop.getByRole('button', { name: '되돌리기' }).click();
  await expect(shop.getByRole('button', { name: '바삭 새우칩 75g 3개' })).toBeVisible();
});

test('개수 칸이 비었거나 숫자가 아니면 저장이 꺼진다', async ({ shop }) => {
  await open(shop, '과자');
  await shop.getByRole('button', { name: /^바삭 새우칩/ }).click();
  const save = shop.getByRole('button', { name: '개수 저장' });
  await expect(save).toBeEnabled();
  await shop.getByLabel('지금 개수').fill('');
  await expect(save).toBeDisabled();
  await shop.getByLabel('지금 개수').fill('12.5');
  await expect(save).toBeDisabled();
  await expect(sheet(shop)).toContainText('개수는 숫자로만 넣어 주세요');
});

test('적은 순, 많은 순, 이름순으로 바꾸고 세부 종류로 나눈다', async ({ shop }) => {
  await open(shop, '과자');
  const names = () => goods(shop).evaluateAll((all) => all.map((x) => x.getAttribute('aria-label')));
  await expect.poll(names).toEqual(['초코 막대과자 47g 없음', '바삭 새우칩 75g 3개', '초코 파이 12개입 24개', '바삭 감자칩 60g 64개', '포도 젤리 50g 재고 미확인']);
  await shop.getByRole('button', { name: /^순서 바꾸기/ }).click();
  await expect.poll(async () => (await names())[0]).toBe('바삭 감자칩 60g 64개');
  await shop.getByRole('button', { name: /^순서 바꾸기/ }).click();
  await expect.poll(async () => (await names())[1]).toBe('바삭 새우칩 75g 3개');
  await shop.getByRole('tab', { name: '초콜릿' }).click();
  await expect.poll(names).toEqual(['초코 막대과자 47g 없음']);
});

test('검색: 이름을 치면 카테고리 대신 결과가 나오고, 지우면 돌아온다. 없으면 "찾는 상품이 없어요."', async ({ shop }) => {
  const box = shop.getByLabel('상품 찾기');
  await box.fill('얼큰');
  await expect(shop.getByRole('heading', { name: '2가지 찾음' })).toBeVisible();
  await expect(shop.getByRole('button', { name: '얼큰 라면 120g 84개' })).toBeVisible();
  await expect(shop.getByRole('button', { name: /^과자/ })).toHaveCount(0);
  await box.fill('없는이름');
  await expect(shop.getByText('찾는 상품이 없어요.')).toBeVisible();
  await shop.getByRole('button', { name: '지우기' }).click();
  await expect(shop.getByRole('button', { name: /^과자/ })).toBeVisible();
});

test('검색 결과에서 고친 개수도 바로 보인다', async ({ shop }) => {
  await shop.getByLabel('상품 찾기').fill('배 주스');
  await shop.getByRole('button', { name: '배 주스 238ml 1,240개' }).click();
  await shop.getByRole('button', { name: '1박스 빼기' }).click();
  await shop.getByRole('button', { name: '개수 저장' }).click();
  await expect(shop.getByRole('button', { name: '배 주스 238ml 1,168개' })).toBeVisible();
});

test('카테고리 추가: 같은 이름은 막고, 추가하면 맨 끝에 나온다', async ({ shop }) => {
  await shop.getByRole('button', { name: '카테고리 추가' }).click();
  await shop.getByRole('button', { name: '추가하기' }).click();
  await expect(sheet(shop).getByRole('alert')).toHaveText('이름을 넣어 주세요');
  await shop.getByLabel('카테고리 이름').fill('라면과국수');
  await shop.getByRole('button', { name: '추가하기' }).click();
  await expect(sheet(shop).getByRole('alert')).toHaveText('이미 있는 카테고리예요');
  await shop.getByLabel('카테고리 이름').fill('건강식품');
  await shop.getByRole('radio').nth(2).click();
  await shop.getByRole('button', { name: '추가하기' }).click();
  await expect(shop.getByRole('status')).toContainText('건강식품 추가함');
  const bays = shop.getByTestId('bay');
  await expect(bays.nth(-2)).toContainText('건강식품');
  await expect(bays.last()).toContainText('카테고리 추가');
  await open(shop, '건강식품');
  await expect(shop.getByText('아직 상품이 없어요')).toBeVisible();
});

test('카테고리 안에서 뒤로 가면 전체 카테고리로 돌아온다', async ({ shop }) => {
  await open(shop, '음료');
  await shop.getByRole('button', { name: '전체 카테고리로' }).click();
  await expect(shop.getByRole('heading', { name: '재고 8가지' })).toBeVisible();
});

test('인터넷이 끊기면 저장이 꺼지고 띠가 나온다. 다시 연결되면 저장된다', async ({ shop, context }) => {
  await open(shop, '과자');
  await shop.getByRole('button', { name: /^바삭 새우칩/ }).click();
  await context.setOffline(true);
  await expect(sheet(shop).getByRole('status')).toHaveText('인터넷이 끊겼어요. 연결되면 다시 바꿀 수 있어요.');
  await expect(shop.getByRole('button', { name: '개수 저장' })).toBeDisabled();
  await context.setOffline(false);
  await shop.getByRole('button', { name: '1개 더하기' }).click();
  await shop.getByRole('button', { name: '개수 저장' }).click();
  await expect(shop.getByRole('button', { name: '바삭 새우칩 75g 4개' })).toBeVisible();
});

test('두 휴대폰이 같은 상품에 하나씩 더하면 둘 다 남는다', async ({ shop, browser, baseURL }) => {
  const other = await (await browser.newContext({ baseURL, storageState: await shop.context().storageState() })).newPage();
  await other.goto('/');
  for (const page of [shop, other]) {
    await open(page, '과자');
    await page.getByRole('button', { name: /^바삭 새우칩/ }).click();
    await page.getByRole('button', { name: '1개 더하기' }).click();
  }
  await shop.getByRole('button', { name: '개수 저장' }).click();
  await expect(shop.getByRole('button', { name: '바삭 새우칩 75g 4개' })).toBeVisible();
  await other.getByRole('button', { name: '개수 저장' }).click();
  await expect(other.getByRole('button', { name: '바삭 새우칩 75g 5개' })).toBeVisible();
  await other.context().close();
});
